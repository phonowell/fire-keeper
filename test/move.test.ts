import { symlink } from 'node:fs/promises'
import { resolve } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import isExist from '../src/isExist.js'
import mkdir from '../src/mkdir.js'
import move from '../src/move.js'
import read from '../src/read.js'
import remove from '../src/remove.js'
import write from '../src/write.js'

const TEMP_DIR = './temp/move'
const fileA = `${TEMP_DIR}/a.txt`
const fileB = `${TEMP_DIR}/b.txt`
const dirTarget = `${TEMP_DIR}/target`
const fileTarget = `${dirTarget}/a.txt`

const cleanup = async () => {
  await remove(TEMP_DIR)
}

describe('move', () => {
  beforeEach(async () => {
    await cleanup()
    await mkdir(TEMP_DIR)
    await write(fileA, 'hello')
    await write(fileB, 'world')
    await mkdir(dirTarget)
  })

  afterEach(async () => {
    await cleanup()
  })

  it('应正常移动单个文件', async () => {
    await move(fileA, dirTarget)
    expect(await isExist(fileTarget)).toBe(true)
    expect(await isExist(fileA)).toBe(false)
  })

  it('应正常移动多个文件', async () => {
    await move([fileA, fileB], dirTarget)
    expect(await isExist(`${dirTarget}/a.txt`)).toBe(true)
    expect(await isExist(`${dirTarget}/b.txt`)).toBe(true)
    expect(await isExist(fileA)).toBe(false)
    expect(await isExist(fileB)).toBe(false)
  })

  it('目标文件也匹配源 glob 时应保留目标文件', async () => {
    await move(`${TEMP_DIR}/**/*.txt`, dirTarget)

    expect(await read(fileTarget)).toBe('hello')
    expect(await read(`${dirTarget}/b.txt`)).toBe('world')
    expect(await isExist(fileA)).toBe(false)
    expect(await isExist(fileB)).toBe(false)
  })

  it('多个源文件映射到同一目标时应拒绝且保留源文件', async () => {
    const other = `${TEMP_DIR}/sub/a.txt`
    await write(other, 'other')

    await expect(move([fileA, other], dirTarget)).rejects.toThrow('same destination')
    expect(await read(fileA)).toBe('hello')
    expect(await read(other)).toBe('other')
    expect(await isExist(fileTarget)).toBe(false)
  })

  it('目标覆盖匹配到的源文件时应拒绝且保留所有文件', async () => {
    await write(fileTarget, 'existing')

    await expect(move(`${TEMP_DIR}/**/*.txt`, dirTarget)).rejects.toThrow('overlaps a source')
    expect(await read(fileA)).toBe('hello')
    expect(await read(fileTarget)).toBe('existing')
  })

  it('目标通过目录链接覆盖另一个源时应保留两个源', async () => {
    const alias = `${TEMP_DIR}/alias`
    const out = `${TEMP_DIR}/out`
    await write(fileTarget, 'existing')
    await symlink(resolve(dirTarget), alias, 'junction')

    await expect(
      move([fileA, fileTarget], (dir) => (dir.endsWith('/target') ? out : alias), {
        concurrency: 1,
      }),
    ).rejects.toThrow('overlaps a source')
    expect(await read(fileA)).toBe('hello')
    expect(await read(fileTarget)).toBe('existing')
    expect(await isExist(out)).toBe(false)
  })

  it('应支持目标路径为函数', async () => {
    const calledNames: string[] = []
    const targetFn = (dirname: string) => {
      calledNames.push(dirname)
      return `${dirTarget}/backup_dir`
    }
    await move(fileA, targetFn)

    // 检查目标文件是否存在且内容正确
    const targetFile = `${dirTarget}/backup_dir/a.txt`
    expect(await isExist(targetFile)).toBe(true)
    expect(await read(targetFile)).toBe('hello')

    // 检查原文件已删除
    expect(await isExist(fileA)).toBe(false)

    // 至少调用过一次 targetFn
    expect(calledNames.length).toBeGreaterThan(0)
  })

  it('应支持自定义并发数', async () => {
    await move([fileA, fileB], dirTarget, { concurrency: 1 })
    expect(await isExist(`${dirTarget}/a.txt`)).toBe(true)
    expect(await isExist(`${dirTarget}/b.txt`)).toBe(true)
  })

  it('copy 失败时应抛出错误', async () => {
    // 使用无效的目标路径来模拟 copy 失败
    const invalidTarget =
      process.platform === 'win32'
        ? `${TEMP_DIR}/invalid<>:"|?*path` // Windows 非法字符
        : `${TEMP_DIR}/\0invalidpath` // Unix 非法字符

    await expect(move(fileA, invalidTarget)).rejects.toThrow()
  })
})
