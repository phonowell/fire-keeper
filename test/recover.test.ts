import { symlink } from 'node:fs/promises'
import { resolve } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import glob from '../src/glob.js'
import isExist from '../src/isExist.js'
import mkdir from '../src/mkdir.js'
import read from '../src/read.js'
import recover from '../src/recover.js'
import remove from '../src/remove.js'
import write from '../src/write.js'

const TEMP_DIR = './temp/recover'

beforeEach(async () => {
  await remove(TEMP_DIR)
  await mkdir(TEMP_DIR)
})

afterEach(async () => {
  await remove(TEMP_DIR)
})

describe('recover', () => {
  it('递归恢复不消耗目录链接外的备份', async () => {
    const root = TEMP_DIR + '/tree'
    const external = TEMP_DIR + '/outside'
    await write(root + '/local.txt.bak', 'local')
    await write(external + '/remote.txt.bak', 'backup')
    await write(external + '/remote.txt', 'current')
    await symlink(resolve(external), root + '/link', 'junction')
    await recover(root + '/**/*.txt')
    expect(await read(root + '/local.txt')).toBe('local')
    expect(await read(external + '/remote.txt')).toBe('current')
    expect(await isExist(external + '/remote.txt.bak')).toBe(true)
  })

  it.each(['keep', 'keep/**', '**/keep'])('恢复时排除目录 %s 及其后代', async (pattern) => {
    const nested = TEMP_DIR + '/keep/nested/file.txt'
    await write(nested + '.bak', 'protected')
    await write(nested, 'current')
    await write(TEMP_DIR + '/other.txt.bak', 'restore')
    await recover([TEMP_DIR + '/**/*.txt', '!' + TEMP_DIR + '/' + pattern])
    expect(await read(nested)).toBe('current')
    expect(await read(nested + '.bak')).toBe('protected')
    expect(await read(TEMP_DIR + '/other.txt')).toBe('restore')
  })

  it('末尾双星号包含深层文件，排除项针对原名', async () => {
    const file = TEMP_DIR + '/nested/file.txt'
    await write(file + '.bak', 'restore')
    await write(file + '.bak.bak', 'protected')
    await recover([TEMP_DIR + '/**', '!' + TEMP_DIR + '/**/*.bak'])
    expect(await read(file)).toBe('restore')
    expect(await read(file + '.bak.bak')).toBe('protected')
  })

  it('字面恢复在原文件及备份均缺失时不命中邻居', async () => {
    const neighbor = TEMP_DIR + '/a1.txt'
    await write(neighbor + '.bak', 'old')
    await write(neighbor, 'current')
    await recover(TEMP_DIR + '/a[1].txt', { literal: true })
    expect(await read(neighbor)).toBe('current')
    expect(await read(neighbor + '.bak')).toBe('old')
  })

  it('跳过无有效原名的备份', async () => {
    for (const name of ['.bak', '..bak', '...bak']) await write(TEMP_DIR + '/' + name, 'keep')
    await recover(TEMP_DIR + '/*')
    for (const name of ['.bak', '..bak', '...bak'])
      expect(await read(TEMP_DIR + '/' + name)).toBe('keep')
  })

  it('应正常恢复单个文件', async () => {
    const file = `${TEMP_DIR}/a.txt`
    const bak = `${file}.bak`
    await write(file, 'current')
    await write(bak, 'backup')
    await recover(file)
    const content = await read(file)
    expect(content).toBe('backup')
    expect(await isExist(bak)).toBe(false)
  })

  it('应正常恢复多个文件', async () => {
    const file1 = `${TEMP_DIR}/b1.txt`
    const file2 = `${TEMP_DIR}/b2.txt`
    const bak1 = `${file1}.bak`
    const bak2 = `${file2}.bak`
    await write(bak1, 'b1')
    await write(bak2, 'b2')
    await recover([file1, file2])
    expect(await read(file1)).toBe('b1')
    expect(await read(file2)).toBe('b2')
    expect(await isExist(bak1)).toBe(false)
    expect(await isExist(bak2)).toBe(false)
  })

  it('应支持自定义并发数', async () => {
    const file = `${TEMP_DIR}/c.txt`
    const bak = `${file}.bak`
    await write(bak, 'concurrent')
    await recover(file, { concurrency: 2 })
    expect(await read(file)).toBe('concurrent')
  })

  it('无备份文件时应无操作', async () => {
    const file = `${TEMP_DIR}/d.txt`
    await expect(recover(file)).resolves.toBeUndefined()
    expect(await isExist(file)).toBe(false)
  })

  it('应正确处理空内容的备份文件', async () => {
    const file = `${TEMP_DIR}/e.txt`
    const bak = `${file}.bak`
    await write(bak, '')
    await recover(file)
    expect(await read(file)).toBe('')
  })

  it('应逐字节恢复包含长文本前缀的二进制备份', async () => {
    const file = `${TEMP_DIR}/mixed.bin`
    const bak = `${file}.bak`
    const bytes = Buffer.concat([Buffer.alloc(8000, 0x61), Buffer.from([0xff, 0xfe])])
    await write(bak, bytes)

    await recover(file)

    expect(await read<Buffer>(file, { raw: true })).toEqual(bytes)
    expect(await isExist(bak)).toBe(false)
  })

  it.skipIf(process.platform !== 'darwin' && process.platform !== 'win32')(
    '大小写不同的恢复目标不能覆盖另一份备份',
    async () => {
      const file = TEMP_DIR + '/a'
      await write(file + '.bak', 'first')
      await write(file + '.BAK.bak', 'second')
      await expect(recover([file, file + '.BAK'], { concurrency: 1 })).rejects.toThrow('overlaps')
      expect(await read(file + '.bak')).toBe('first')
      expect(await read(file + '.BAK.bak')).toBe('second')
    },
  )

  it('恢复目标与另一份备份重叠时应保留所有备份', async () => {
    const file = `${TEMP_DIR}/chain.txt`
    await write(`${file}.bak`, 'first')
    await write(`${file}.bak.bak`, 'second')

    await expect(recover([file, `${file}.bak`])).rejects.toThrow('overlaps a backup')
    expect(await read(`${file}.bak`)).toBe('first')
    expect(await read(`${file}.bak.bak`)).toBe('second')
    expect(await isExist(file)).toBe(false)
  })

  it('目录别名不能绕过备份重叠检查', async () => {
    const file = TEMP_DIR + '/real/file'
    await write(file + '.bak', 'first')
    await write(file + '.bak.bak', 'second')
    await symlink(resolve(TEMP_DIR, 'real'), TEMP_DIR + '/alias', 'junction')
    await expect(recover([file, TEMP_DIR + '/alias/file.bak'], { concurrency: 1 })).rejects.toThrow(
      'overlaps a backup',
    )
    expect(await read(file + '.bak')).toBe('first')
    expect(await read(file + '.bak.bak')).toBe('second')
    expect(await isExist(file)).toBe(false)
  })

  it('同一备份通过不同目录别名输入时只恢复一次', async () => {
    const file = TEMP_DIR + '/real/file'
    await write(file + '.bak', 'first')
    await symlink(resolve(TEMP_DIR, 'real'), TEMP_DIR + '/alias', 'junction')
    await recover([file, TEMP_DIR + '/alias/file'])
    expect(await read(file)).toBe('first')
    expect(await isExist(file + '.bak')).toBe(false)
  })

  it('文件名包含 .bak 时应只移除末尾备份后缀', async () => {
    const file = `${TEMP_DIR}/a.bak.txt`
    const bak = `${file}.bak`
    await write(bak, 'bak-in-name')

    await recover(file)

    expect(await read(file)).toBe('bak-in-name')
    expect(await isExist(`${TEMP_DIR}/a.txt.bak`)).toBe(false)
    expect(await isExist(bak)).toBe(false)
  })

  it.each([false, true])('缺少同名备份不能误恢复相邻文件，使用缓存 %s', async (listed) => {
    const file = TEMP_DIR + '/p[1].txt'
    const sibling = TEMP_DIR + '/p1.txt'
    await write(file, 'wanted')
    await write(sibling, 'current')
    await write(sibling + '.bak', 'old')
    const paths = listed ? await glob(file, { literal: true }) : file
    await recover(paths)
    expect(await read(sibling)).toBe('current')
    expect(await read(sibling + '.bak')).toBe('old')
  })
  it('原文件已删除时优先恢复含方括号的同名备份', async () => {
    const file = TEMP_DIR + '/p[1].txt'
    const sibling = TEMP_DIR + '/p1.txt'
    await write(file + '.bak', 'brackets')
    await write(sibling + '.bak', 'neighbor')
    await recover(file)
    expect(await read(file)).toBe('brackets')
    expect(await read(sibling + '.bak')).toBe('neighbor')
  })
})
