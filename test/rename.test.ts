import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import isExist from '../src/isExist.js'
import mkdir from '../src/mkdir.js'
import read from '../src/read.js'
import remove from '../src/remove.js'
import rename from '../src/rename.js'
import write from '../src/write.js'

const TEMP_DIR = './temp/rename'
const tempFile = (name: string) => `${TEMP_DIR}/${name}`

describe('rename - 真实文件系统测试', () => {
  beforeEach(async () => {
    await remove(TEMP_DIR)
    await mkdir(TEMP_DIR)
  })

  afterEach(async () => {
    await remove(TEMP_DIR)
  })

  it('应能重命名真实文件', async () => {
    const srcFile = tempFile('test.txt')
    const targetName = 'renamed.txt'
    const targetFile = tempFile(targetName)

    await write(srcFile, 'hello')
    await rename(srcFile, targetName)

    expect(await isExist(targetFile)).toBe(true)
    expect(await isExist(srcFile)).toBe(false)
    expect(await read(targetFile)).toBe('hello')
  })

  it('应能重命名真实目录', async () => {
    const srcDir = tempFile('testdir')
    const targetName = 'renameddir'
    const targetDir = tempFile(targetName)
    const testFile = `${srcDir}/file.txt`

    await mkdir(srcDir)
    await write(testFile, 'content')
    await rename(srcDir, targetName)

    expect(await isExist(targetDir)).toBe(true)
    expect(await isExist(srcDir)).toBe(false)
    expect(await read(`${targetDir}/file.txt`)).toBe('content')
  })

  it('重命名不存在的文件应抛出错误', async () => {
    await expect(rename(tempFile('notexist.txt'), 'renamed.txt')).rejects.toThrow()
  })

  it('同名文件替换后只保留源内容', async () => {
    const src = tempFile('a.txt')
    await write(src, 'new')
    await write(tempFile('b.txt'), 'old')
    await rename(src, 'b.txt')
    expect(await isExist(src)).toBe(false)
    expect(await read(tempFile('b.txt'))).toBe('new')
  })

  it('文件不能覆盖非空目录', async () => {
    const src = tempFile('a.txt')
    await write(src, 'source')
    await write(tempFile('dst/keep.txt'), 'keep')
    await expect(rename(src, 'dst')).rejects.toThrow()
    expect(await read(tempFile('dst/keep.txt'))).toBe('keep')
    expect(await read(src)).toBe('source')
  })

  it('重命名目录不递归清空已有目录', async () => {
    await write(tempFile('src/a.txt'), 'source')
    await write(tempFile('dst/b.txt'), 'existing')
    await expect(rename(tempFile('src'), 'dst')).rejects.toThrow()
    expect(await read(tempFile('dst/b.txt'))).toBe('existing')
    expect(await read(tempFile('src/a.txt'))).toBe('source')
  })

  it.each(['', '.', '..', '../sibling.txt', 'nested/file', 'nested\\file'])(
    '拒绝路径 %s',
    async (name) => {
      const src = tempFile('sub/a.txt')
      await write(src, 'source')
      await expect(rename(src, name)).rejects.toThrow(TypeError)
      expect(await read(src)).toBe('source')
    },
  )

  it('重命名包含特殊字符的文件', async () => {
    const srcFile = tempFile('测试文件.txt')
    const targetName = '重命名文件.txt'
    const targetFile = tempFile(targetName)

    await write(srcFile, 'unicode content')
    await rename(srcFile, targetName)

    expect(await isExist(targetFile)).toBe(true)
    expect(await isExist(srcFile)).toBe(false)
    expect(await read(targetFile)).toBe('unicode content')
  })

  it('重命名时保持在同一目录', async () => {
    const subDir = tempFile('subdir')
    const srcFile = `${subDir}/original.txt`
    const targetName = 'renamed.txt'
    const targetFile = `${subDir}/${targetName}`

    await mkdir(subDir)
    await write(srcFile, 'test')
    await rename(srcFile, targetName)

    expect(await isExist(targetFile)).toBe(true)
    expect(await isExist(srcFile)).toBe(false)
    // 验证文件仍在同一目录下
    expect(targetFile.startsWith(subDir)).toBe(true)
  })
})
