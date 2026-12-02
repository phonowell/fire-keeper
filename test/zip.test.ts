import { createReadStream } from 'node:fs'
import type * as Fs from 'node:fs'
import { readdir } from 'node:fs/promises'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import isExist from '../src/isExist.js'
import mkdir from '../src/mkdir.js'
import read from '../src/read.js'
import remove from '../src/remove.js'
import stat from '../src/stat.js'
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

  it('应能压缩单个文件', async () => {
    await zip(tempSrcFile, TEMP_DIR, 'single.zip')
    const zipPath = tempFile('single.zip')
    expect(await isExist(zipPath)).toBe(true)
    // 检查文件大小大于0
    const info = await stat(zipPath)
    expect(info?.size).toBeGreaterThan(0)
  })

  it('应能压缩目录且非空包', async () => {
    await zip(tempSrcDir, TEMP_DIR, 'dir.zip')
    const zipPath = tempFile('dir.zip')
    expect(await isExist(zipPath)).toBe(true)
    const info = await stat(zipPath)
    // 空 zip 约 22 字节；含文件必然更大，防止目录未被展开的回归
    expect(info?.size).toBeGreaterThan(100)
  })

  it('应能压缩多个文件', async () => {
    const files = [tempSrcFile, `${tempSrcDir}/a.txt`]
    await zip(files, TEMP_DIR, 'multi.zip')
    const zipPath = tempFile('multi.zip')
    expect(await isExist(zipPath)).toBe(true)
    const info = await stat(zipPath)
    expect(info?.size).toBeGreaterThan(0)
  })

  it('应自动推断文件名和 base', async () => {
    await zip(tempSrcFile, TEMP_DIR)
    const zipPath = tempFile('zip.zip')
    expect(await isExist(zipPath)).toBe(true)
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
})
