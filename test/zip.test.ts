import { createReadStream } from 'node:fs'
import type * as Fs from 'node:fs'
import { link, readdir, readFile, symlink, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import glob from '../src/glob.js'
import isExist from '../src/isExist.js'
import mkdir from '../src/mkdir.js'
import read from '../src/read.js'
import remove from '../src/remove.js'
import write from '../src/write.js'
import zip from '../src/zip.js'

vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof Fs>()
  return { ...fs, createReadStream: vi.fn(fs.createReadStream) }
})

const TEMP_DIR = './temp/zip'
const tempFile = (name: string) => `${TEMP_DIR}/${name}`
const tempSrcDir = tempFile('srcdir')
const tempSrcFile = tempFile('file.txt')

const entryNames = async (filename: string) => {
  const bytes = await readFile(tempFile(filename))
  const end = bytes.lastIndexOf(Buffer.from('PK\x05\x06'))
  expect(end).toBeGreaterThanOrEqual(0)
  const count = bytes.readUInt16LE(end + 10)
  let offset = bytes.readUInt32LE(end + 16)
  const names: string[] = []
  for (let i = 0; i < count; i++) {
    expect(bytes.readUInt32LE(offset)).toBe(0x02014b50)
    const length = bytes.readUInt16LE(offset + 28)
    names.push(bytes.toString('utf8', offset + 46, offset + 46 + length))
    offset += 46 + length + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32)
  }
  return names.sort()
}

describe('zip - 真实文件系统测试', () => {
  beforeEach(async () => {
    await remove(TEMP_DIR)
    await mkdir(TEMP_DIR)
    await write(tempSrcFile, 'hello zip')
    await mkdir(tempSrcDir)
    await write(`${tempSrcDir}/a.txt`, 'A')
    await write(`${tempSrcDir}/b.txt`, 'B')
  })

  afterEach(async () => {
    await remove(TEMP_DIR)
  })

  it('关闭 globstar 仍归档已选目录的深层文件', async () => {
    await write(tempSrcDir + '/sub/deep/file', 'nested')
    const listed = await glob(tempSrcDir, {
      onlyFiles: false,
      globstar: false,
      ignore: ['**/unused'],
    })
    await zip(listed, TEMP_DIR, 'nested.zip')
    expect(await entryNames('nested.zip')).toContain('srcdir/sub/deep/file')
  })

  it('目录和递归通配符都不打包链接指向的外部内容', async () => {
    const external = tempFile('external')
    await write(external + '/private.txt', 'private')
    await symlink(resolve(external), tempSrcDir + '/alias', 'junction')
    for (const input of [tempSrcDir, tempSrcDir + '/**/*']) {
      await zip(input, TEMP_DIR, { base: tempSrcDir, filename: 'safe.zip' })
      expect((await entryNames('safe.zip')).sort()).toEqual(['a.txt', 'b.txt'])
    }
  })

  it.skipIf(process.platform === 'win32')('更新私有归档不放宽权限', async () => {
    const output = tempFile('private.zip')
    await write(output, 'previous', { mode: 0o600 })
    await zip(tempSrcFile, TEMP_DIR, 'private.zip')
    expect((await stat(output)).mode & 0o777).toBe(0o600)
  })

  it('空白输出目录不能回退到当前目录', async () => {
    await expect(zip(tempSrcFile, '   ', 'nested/invalid.zip')).rejects.toThrow(/directory/)
  })

  it('复用目录列表时归档不含 ignore 匹配项', async () => {
    const listed = await glob(tempSrcDir, { onlyFiles: false, ignore: ['**/b.txt'] })
    await zip(listed, TEMP_DIR, 'ignored.zip')
    expect(await entryNames('ignored.zip')).toEqual(['srcdir/a.txt'])
  })

  it('拒绝文件名中的路径', async () => {
    await write(tempSrcFile, 'source')
    await expect(zip(tempSrcFile, TEMP_DIR, { filename: 'nested/file.zip' })).rejects.toThrow(
      /filename/,
    )
  })

  it('省略文件名时以目标目录命名', async () => {
    await zip(tempSrcFile, TEMP_DIR)
    expect(await entryNames('zip.zip')).toEqual(['file.txt'])
  })

  it('展开已列出的目录时遵守原排除模式', async () => {
    const listed = await glob([tempSrcDir, '!' + tempSrcDir + '/b.txt'], { onlyFiles: false })
    await zip(listed, TEMP_DIR, 'filtered.zip')
    expect(await entryNames('filtered.zip')).toEqual(['srcdir/a.txt'])
  })

  it('展开目录并保留目录名', async () => {
    await zip(tempSrcDir, TEMP_DIR, 'dir.zip')
    expect(await entryNames('dir.zip')).toEqual(['srcdir/a.txt', 'srcdir/b.txt'])
  })

  it('多个输入以公共目录为基准', async () => {
    await zip([tempSrcFile, tempSrcDir + '/a.txt'], TEMP_DIR, 'multi.zip')
    expect(await entryNames('multi.zip')).toEqual(['file.txt', 'srcdir/a.txt'])
  })

  it('保留通配符前缀和完整相对路径，排除模式不影响基准目录', async () => {
    await write(tempFile('filter.txt'), 'skip')
    await zip(['!' + tempFile('filter.txt'), tempFile('fi*.txt')], TEMP_DIR, 'files.zip')
    expect(await entryNames('files.zip')).toEqual(['file.txt'])
  })

  it('指定 base 时只保留其下的相对路径', async () => {
    await zip(tempSrcDir, TEMP_DIR, { base: tempSrcDir, filename: 'relative.zip' })
    expect(await entryNames('relative.zip')).toEqual(['a.txt', 'b.txt'])
  })

  it('不把同名前缀当成父目录，失败保留旧归档', async () => {
    const output = tempFile('existing.zip')
    await write(output, 'previous')
    await expect(
      zip(tempSrcDir, TEMP_DIR, { base: tempFile('src'), filename: 'existing.zip' }),
    ).rejects.toThrow('outside base')
    expect(await read(output)).toBe('previous')
  })

  it('输入没有匹配文件时保留已有归档且不创建新文件', async () => {
    const output = tempFile('existing.zip')
    await write(output, 'previous')
    await zip(tempFile('*.missing'), TEMP_DIR, 'existing.zip')
    await zip(tempFile('*.missing'), TEMP_DIR, 'new.zip')
    expect(await isExist(tempFile('new.zip'))).toBe(false)
    expect(await read(output)).toBe('previous')
  })

  it('目标目录不存在时应自动创建', async () => {
    const targetDir = tempFile('nested/a/b')
    await zip(tempSrcFile, targetDir, 'nested.zip')
    expect(await isExist(`${targetDir}/nested.zip`)).toBe(true)
  })

  it('源与输出相同时应拒绝并保留原文件', async () => {
    const original = tempFile('original.zip')
    await write(original, 'original bytes')

    await expect(zip(original, TEMP_DIR, 'original.zip')).rejects.toThrow('only source')
    expect(await read(original)).toBe('original bytes')
  })

  it('根据实际文件系统区分输出别名和不同的输入', async () => {
    const src = tempFile('original.zip')
    await write(src, 'original')
    if (await isExist(tempFile('ORIGINAL.zip'))) {
      await expect(zip(src, TEMP_DIR, 'ORIGINAL.zip')).rejects.toThrow('only source')
    } else {
      await zip(src, TEMP_DIR, 'ORIGINAL.zip')
      expect(await entryNames('ORIGINAL.zip')).toEqual(['original.zip'])
    }
    expect(await read(src)).toBe('original')
  })

  it('不把旧归档的硬链接加入新归档', async () => {
    const output = tempFile('old.zip')
    await write(output, 'previous')
    await link(output, tempSrcDir + '/alias.zip')
    await zip(tempSrcDir, TEMP_DIR, 'old.zip')
    expect(await entryNames('old.zip')).toEqual(['srcdir/a.txt', 'srcdir/b.txt'])
    expect(await read(tempSrcDir + '/alias.zip')).toBe('previous')
  })

  it('输出目录是源目录的链接时仍保留唯一输入', async () => {
    const src = tempSrcDir + '/existing.zip'
    await write(src, 'original')
    const alias = tempFile('alias')
    await symlink(resolve(tempSrcDir), alias, 'junction')
    await expect(zip(src, alias, 'existing.zip')).rejects.toThrow('only source')
    expect(await read(src)).toBe('original')
  })

  it('读取源文件失败时应保留现有归档并清理临时输出', async () => {
    const output = tempFile('existing.zip')
    await write(output, 'previous archive')
    const fs = await vi.importActual<typeof Fs>('node:fs')
    vi.mocked(createReadStream).mockImplementationOnce(() =>
      fs.createReadStream(tempFile('missing')),
    )

    await expect(zip(tempSrcFile, TEMP_DIR, 'existing.zip')).rejects.toThrow('ENOENT')
    expect(await read(output)).toBe('previous archive')
    expect((await readdir(TEMP_DIR)).sort()).toEqual(['existing.zip', 'file.txt', 'srcdir'])
  })

  it('含模式字符的目录按字面展开，保留目录层级', async () => {
    const dir = tempFile('part[1]')
    await write(dir + '/a.txt', 'first')
    await write(tempFile('part1/b.txt'), 'other')
    await zip(dir, TEMP_DIR, 'brackets.zip')
    expect(await entryNames('brackets.zip')).toEqual(['part[1]/a.txt'])
    await zip(dir + '/*.txt', TEMP_DIR, 'pattern.zip')
    expect(await entryNames('pattern.zip')).toEqual(['a.txt'])
  })

  it('已列出的输入失效后不能重新解释为通配符', async () => {
    const file = tempFile('p[1].txt')
    await write(file, 'wanted')
    await write(tempFile('p1.txt'), 'sibling')
    const listed = await glob(file, { literal: true })
    await remove(listed)
    await zip(listed, TEMP_DIR, 'missing.zip')
    expect(await isExist(tempFile('missing.zip'))).toBe(false)
    const empty = await glob(tempFile('*.missing'))
    await zip(empty, TEMP_DIR, 'empty.zip')
    expect(await isExist(tempFile('empty.zip'))).toBe(false)
  })
})
