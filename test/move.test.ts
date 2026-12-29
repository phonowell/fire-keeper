import fs, { symlink, readlink } from 'node:fs/promises'
import { resolve } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import glob from '../src/glob.js'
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

  it('禁用 globstar 时目录完整递归，排除模式只匹配指定层级', async () => {
    const tree = TEMP_DIR + '/tree'
    await write(tree + '/sub/keep', 'excluded')
    await write(tree + '/sub/deep/keep', 'included')
    const listed = await glob(tree, {
      onlyFiles: false,
      globstar: false,
      ignore: [tree + '/**/keep'],
    })
    await move(listed, TEMP_DIR + '/out')
    expect(await read(TEMP_DIR + '/out/tree/sub/deep/keep')).toBe('included')
    expect(await isExist(TEMP_DIR + '/out/tree/sub/keep')).toBe(false)
    expect(await isExist(tree + '/sub/keep')).toBe(true)
    expect(await isExist(tree + '/sub/deep/keep')).toBe(false)
  })

  it('带过滤条件的列表缺少源时中止整批移动', async () => {
    const listed = await glob([fileA, fileB], { ignore: ['**/unrelated'] })
    await fs.unlink(fileB)
    await expect(move(listed, dirTarget)).rejects.toThrow()
    expect(await read(fileA)).toBe('hello')
    expect(await fs.readdir(dirTarget)).toEqual([])
  })

  it('同一目标下仅大小写不同的文件不能静默覆盖', async () => {
    const other = TEMP_DIR + '/other/A.txt'
    await write(other, 'other')
    const moving = move([fileA, other], dirTarget, { concurrency: 1 })
    if (process.platform === 'darwin' || process.platform === 'win32') {
      await expect(moving).rejects.toThrow('same destination')
      expect(await read(fileA)).toBe('hello')
      expect(await read(other)).toBe('other')
      expect(await isExist(fileTarget)).toBe(false)
    } else {
      await moving
      expect(await read(fileTarget)).toBe('hello')
      expect(await read(dirTarget + '/A.txt')).toBe('other')
    }
  })

  it('递归处理目录时保留排除的后代', async () => {
    const tree = TEMP_DIR + '/tree'
    await write(tree + '/sub/keep.txt', 'keep')
    await write(tree + '/sub/drop.txt', 'drop')
    const patterns = [tree, '!' + tree + '/**/keep.txt']
    await move(patterns, TEMP_DIR + '/out')
    expect(await isExist(tree + '/sub/keep.txt')).toBe(true)
    expect(await isExist(tree + '/sub/drop.txt')).toBe(false)
    expect(await isExist(TEMP_DIR + '/out/tree/sub/keep.txt')).toBe(false)
    expect(await isExist(TEMP_DIR + '/out/tree/sub/drop.txt')).toBe(true)
  })

  it.skipIf(process.platform === 'win32')('移动嵌套目录保留断链、空目录和隐藏文件', async () => {
    const tree = TEMP_DIR + '/tree'
    const output = dirTarget + '/tree'
    await mkdir(tree + '/sub/empty')
    await symlink('../missing', tree + '/sub/dangling')
    await write(tree + '/sub/.config', 'kept')
    await move(tree, dirTarget)
    expect(await readlink(output + '/sub/dangling')).toBe('../missing')
    expect(await isExist(output + '/sub/empty')).toBe(true)
    expect(await read(output + '/sub/.config')).toBe('kept')
    expect(await isExist(tree)).toBe(false)
  })

  it('目标计算期间新增的文件不随源目录删除', async () => {
    const tree = TEMP_DIR + '/live'
    await write(tree + '/original', 'before')
    await move(tree, async () => {
      await write(tree + '/late', 'later')
      return dirTarget
    })
    expect(await isExist(tree + '/late')).toBe(true)
    expect(await isExist(dirTarget + '/live/original')).toBe(true)
    expect(await isExist(dirTarget + '/live/late')).toBe(false)
  })

  it('复制完成后源内容被修改时保留新版本', async () => {
    const copy = fs.copyFile
    const copying = vi.spyOn(fs, 'copyFile').mockImplementationOnce(async (src, dest) => {
      await copy(src, dest)
      await write(String(src), 'updated during copy', { flag: 'a' })
    })
    try {
      await expect(move(fileA, dirTarget)).rejects.toThrow()
      expect(await read(fileA)).toBe('helloupdated during copy')
      expect(await read(fileTarget)).toBe('hello')
    } finally {
      copying.mockRestore()
    }
  })

  it('目标回调替换源文件时不搬走新文件', async () => {
    await expect(
      move(fileA, async () => {
        await write(fileA, 'replacement')
        return dirTarget
      }),
    ).rejects.toThrow()
    expect(await read(fileA)).toBe('replacement')
    expect(await isExist(fileTarget)).toBe(false)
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

  it('部分复制失败时所有源都保留，已完成的副本仍可用', async () => {
    await write(dirTarget + '/b.txt/keep.txt', 'existing')
    await expect(move([fileA, fileB], dirTarget, { concurrency: 1 })).rejects.toThrow(
      AggregateError,
    )
    expect(await read(fileA)).toBe('hello')
    expect(await read(fileB)).toBe('world')
    expect(await read(fileTarget)).toBe('hello')
    expect(await read(dirTarget + '/b.txt/keep.txt')).toBe('existing')
  })

  it('拒绝嵌套目标，避免并发合并时覆盖内容', async () => {
    const folder = TEMP_DIR + '/folder'
    const child = TEMP_DIR + '/other/x.txt'
    await write(folder + '/x.txt', 'first')
    await write(child, 'second')
    await expect(
      move([folder, child], (dir) => (dir.endsWith('/other') ? dirTarget + '/folder' : dirTarget)),
    ).rejects.toThrow('overlapping destinations')
    expect(await read(folder + '/x.txt')).toBe('first')
    expect(await read(child)).toBe('second')
    expect(await isExist(dirTarget + '/folder')).toBe(false)
  })

  it('拒绝将目录覆盖到其他源的父级', async () => {
    const folder = TEMP_DIR + '/incoming/target'
    await write(folder + '/a.txt', 'new')
    await write(fileTarget, 'old')
    await expect(
      move([folder, fileTarget], (dir) =>
        dir.endsWith('/incoming') ? TEMP_DIR : TEMP_DIR + '/out',
      ),
    ).rejects.toThrow('overlaps a source')
    expect(await read(fileTarget)).toBe('old')
    expect(await read(folder + '/a.txt')).toBe('new')
  })
  it('移动到原目录不会擅自改名', async () => {
    await expect(move(fileA, TEMP_DIR)).rejects.toThrow('overlaps a source')
    expect(await read(fileA)).toBe('hello')
    expect(await isExist(TEMP_DIR + '/a.copy.txt')).toBe(false)
  })
})
