import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import isExist from '../src/isExist.js'
import mkdir from '../src/mkdir.js'
import read from '../src/read.js'
import recover from '../src/recover.js'
import remove from '../src/remove.js'
import write from '../src/write.js'

const TEMP_DIR = './temp/recover'

beforeEach(async () => {
  await mkdir(TEMP_DIR)
  await remove(TEMP_DIR)
})

afterEach(async () => {
  await remove(TEMP_DIR)
})

describe('recover', () => {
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

  it('恢复目标与另一份备份重叠时应保留所有备份', async () => {
    const file = `${TEMP_DIR}/chain.txt`
    await write(`${file}.bak`, 'first')
    await write(`${file}.bak.bak`, 'second')

    await expect(recover([file, `${file}.bak`])).rejects.toThrow('overlaps a backup')
    expect(await read(`${file}.bak`)).toBe('first')
    expect(await read(`${file}.bak.bak`)).toBe('second')
    expect(await isExist(file)).toBe(false)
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
})
