import fs, { chmod, readFile, readdir, stat, symlink, readlink } from 'node:fs/promises'
import { resolve } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import copy from '../src/copy.js'
import glob from '../src/glob.js'
import isExist from '../src/isExist.js'
import mkdir from '../src/mkdir.js'
import move from '../src/move.js'
import read from '../src/read.js'
import remove from '../src/remove.js'
import write from '../src/write.js'

const TEMP_DIR = './temp/copy'

describe('copy', () => {
  beforeEach(async () => {
    await remove(TEMP_DIR)
    await mkdir(TEMP_DIR)
  })

  afterEach(async () => {
    await remove(TEMP_DIR)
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
    await copy(listed, TEMP_DIR + '/out')
    expect(await read(TEMP_DIR + '/out/tree/sub/deep/keep')).toBe('included')
    expect(await isExist(TEMP_DIR + '/out/tree/sub/keep')).toBe(false)
    expect(await isExist(tree + '/sub/keep')).toBe(true)
    expect(await isExist(tree + '/sub/deep/keep')).toBe(true)
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0).each([
    { name: 'copy', operation: copy },
    { name: 'move', operation: move },
  ])('$name 读取嵌套文件失败时保留旧目标和源', async ({ operation }) => {
    const src = TEMP_DIR + '/tree/sub/file.txt'
    const dest = TEMP_DIR + '/out/tree/sub/file.txt'
    await write(src, 'new')
    await write(dest, 'old')
    await chmod(src, 0)
    try {
      await expect(operation(TEMP_DIR + '/tree', TEMP_DIR + '/out')).rejects.toThrow()
    } finally {
      await chmod(src, 0o600)
    }
    expect(await readFile(src, 'utf8')).toBe('new')
    expect(await readFile(dest, 'utf8')).toBe('old')
    expect(await readdir(TEMP_DIR + '/out/tree/sub')).toEqual(['file.txt'])
  })

  it('跨子目录共享并发上限', async () => {
    const tree = TEMP_DIR + '/tree'
    for (let i = 0; i < 8; i++) await write(tree + '/' + (i % 2) + '/' + i, 'content')
    const copyFile = fs.copyFile
    let active = 0
    let peak = 0
    const spy = vi.spyOn(fs, 'copyFile').mockImplementation(async (...args) => {
      peak = Math.max(peak, ++active)
      try {
        await copyFile(...args)
      } finally {
        active--
      }
    })
    try {
      await copy(tree, TEMP_DIR + '/out', { concurrency: 2 })
      expect(spy).toHaveBeenCalledTimes(8)
      expect(peak).toBeLessThanOrEqual(2)
      expect(await readFile(TEMP_DIR + '/out/tree/1/7', 'utf8')).toBe('content')
    } finally {
      spy.mockRestore()
    }
  })

  it('合并目录不能沿目标子目录链接写入', async () => {
    const other = TEMP_DIR + '/other'
    await write(other + '/file.txt', 'old')
    await write(TEMP_DIR + '/tree/sub/file.txt', 'new')
    await mkdir(TEMP_DIR + '/out/tree')
    await symlink(resolve(other), TEMP_DIR + '/out/tree/sub', 'junction')
    await expect(copy(TEMP_DIR + '/tree', TEMP_DIR + '/out')).rejects.toThrow()
    expect(await readFile(other + '/file.txt', 'utf8')).toBe('old')
  })

  it.skipIf(process.platform === 'win32')('保留空目录、目录权限及相对断链', async () => {
    const src = TEMP_DIR + '/tree'
    const dest = TEMP_DIR + '/out/tree'
    await mkdir([src + '/empty', dest])
    await chmod(src + '/empty', 0o700)
    await chmod(dest, 0o750)
    await symlink('../missing', src + '/link')
    await copy(src, TEMP_DIR + '/out')
    expect((await stat(dest)).mode & 0o777).toBe(0o750)
    expect((await stat(dest + '/empty')).mode & 0o777).toBe(0o700)
    expect(await readlink(dest + '/link')).toBe('../missing')
  })

  it.skipIf(process.platform !== 'darwin')(
    '拒绝把两个来源复制到 Unicode 等价的新路径',
    async () => {
      const a = TEMP_DIR + '/a/café.txt'
      const b = TEMP_DIR + '/b/cafe\u0301.txt'
      await write(a, 'first')
      await write(b, 'second')
      await expect(copy([a, b], TEMP_DIR + '/new/out')).rejects.toThrow('same destination')
      expect(await isExist(TEMP_DIR + '/new')).toBe(false)
    },
  )

  it('递归处理目录时保留排除的后代', async () => {
    const tree = TEMP_DIR + '/tree'
    await write(tree + '/sub/keep.txt', 'keep')
    await write(tree + '/sub/drop.txt', 'drop')
    const patterns = [tree, '!' + tree + '/**/keep.txt']
    await copy(patterns, TEMP_DIR + '/out')
    expect(await isExist(tree + '/sub/keep.txt')).toBe(true)
    expect(await isExist(tree + '/sub/drop.txt')).toBe(true)
    expect(await isExist(TEMP_DIR + '/out/tree/sub/keep.txt')).toBe(false)
    expect(await isExist(TEMP_DIR + '/out/tree/sub/drop.txt')).toBe(true)
  })

  it('回调返回路径时不能越出目标目录', async () => {
    const file = TEMP_DIR + '/a.txt'
    await write(file, 'source')
    await expect(
      copy(file, TEMP_DIR + '/out', { filename: async () => '../escape.txt' }),
    ).rejects.toMatchObject({
      errors: [expect.objectContaining({ message: expect.stringMatching(/filename/) })],
    })
    expect(await isExist(TEMP_DIR + '/escape.txt')).toBe(false)
  })

  it('应正常复制单个文件，自动生成.copy文件', async () => {
    const src = `${TEMP_DIR}/a.txt`
    await write(src, 'hello')
    await copy(src)
    expect(await read(`${TEMP_DIR}/a.copy.txt`)).toBe('hello')
  })

  it('应支持目标目录为字符串/函数/异步函数', async () => {
    const src = `${TEMP_DIR}/b.txt`
    await write(src, 'world')
    const dist = `${TEMP_DIR}/dist`
    await mkdir(dist)
    await copy(src, dist)
    expect(await read(`${dist}/b.txt`)).toBe('world')

    const distFn = `${TEMP_DIR}/dist_fn`
    await mkdir(distFn)
    await copy(src, () => distFn)
    expect(await read(`${distFn}/b.txt`)).toBe('world')

    const distAsync = `${TEMP_DIR}/dist_async`
    await copy(src, async () => {
      await mkdir(distAsync)
      return distAsync
    })
    expect(await read(`${distAsync}/b.txt`)).toBe('world')
  })

  it('应支持 options 为字符串/函数/异步函数/对象', async () => {
    const src = `${TEMP_DIR}/c.txt`
    await write(src, 'rename')
    await copy(src, undefined, 'renamed.txt')
    expect(await read(`${TEMP_DIR}/renamed.txt`)).toBe('rename')

    await copy(src, undefined, (name: string) => Promise.resolve(`async_${name}`))
    expect(await read(`${TEMP_DIR}/async_c.txt`)).toBe('rename')

    await copy(src, undefined, { filename: 'fixed.txt' })
    expect(await read(`${TEMP_DIR}/fixed.txt`)).toBe('rename')

    await copy(src, undefined, { filename: (name: string) => `fn_${name}` })
    expect(await read(`${TEMP_DIR}/fn_c.txt`)).toBe('rename')
  })

  it('应支持多文件复制及并发参数', async () => {
    const src1 = `${TEMP_DIR}/d.txt`
    const src2 = `${TEMP_DIR}/e.txt`
    await write(src1, 'd')
    await write(src2, 'e')
    await copy([src1, src2])
    expect(await read(`${TEMP_DIR}/d.copy.txt`)).toBe('d')
    expect(await read(`${TEMP_DIR}/e.copy.txt`)).toBe('e')

    await copy([src1, src2], undefined, { concurrency: 2 })
    expect(await isExist(`${TEMP_DIR}/d.copy.txt`)).toBe(true)
    expect(await isExist(`${TEMP_DIR}/e.copy.txt`)).toBe(true)
  })

  it('目标目录不存在时自动创建', async () => {
    const src = `${TEMP_DIR}/f.txt`
    await write(src, 'auto')
    const newDir = `${TEMP_DIR}/newdir`
    await copy(src, newDir)
    expect(await read(`${newDir}/f.txt`)).toBe('auto')
  })

  it('应支持直接复制目录到目标目录', async () => {
    const srcDir = `${TEMP_DIR}/folder`
    const nestedFile = `${srcDir}/nested/a.txt`
    const dist = `${TEMP_DIR}/dir-dist`

    await write(nestedFile, 'dir-copy')
    await copy(srcDir, dist)

    expect(await read(`${dist}/folder/nested/a.txt`)).toBe('dir-copy')
  })

  it('glob 模式应同时复制匹配到的目录', async () => {
    const mix = `${TEMP_DIR}/mix`
    const dist = `${TEMP_DIR}/mix-dist`
    await write(`${mix}/a.txt`, 'a')
    await write(`${mix}/sub/b.txt`, 'b')

    await copy(`${mix}/*`, dist)

    expect(await read(`${dist}/a.txt`)).toBe('a')
    expect(await read(`${dist}/sub/b.txt`)).toBe('b')
  })

  it('覆盖已有文件', async () => {
    const src = `${TEMP_DIR}/g.txt`
    await write(src, 'old')
    const target = `${TEMP_DIR}/g.copy.txt`
    await write(target, 'will be replaced')
    await copy(src)
    expect(await read(target)).toBe('old')
  })
  it('允许省略目标目录并通过选项异步改名', async () => {
    await write(TEMP_DIR + '/a.txt', 'a')
    await copy(TEMP_DIR + '/a.txt', undefined, { filename: async (name) => 'new-' + name })
    expect(await read(TEMP_DIR + '/new-a.txt')).toBe('a')
  })

  it('多个源映射到同名目标时不覆盖旧文件', async () => {
    const files = [`${TEMP_DIR}/left/a.txt`, `${TEMP_DIR}/right/a.txt`]
    const out = `${TEMP_DIR}/out`
    await write(out + '/a.txt', 'old')
    for (const file of files) await write(file, file)
    await expect(copy(files, out)).rejects.toThrow('same destination')
    expect(await read(out + '/a.txt')).toBe('old')
  })

  it('异步目标计算失败不留下部分副本', async () => {
    const files = [`${TEMP_DIR}/a.txt`, `${TEMP_DIR}/b.txt`]
    for (const file of files) await write(file, file)
    await expect(
      copy(files, undefined, {
        concurrency: 1,
        filename: async (name) => {
          if (name === 'b.txt') throw new Error('invalid name')
          return 'out.txt'
        },
      }),
    ).rejects.toThrow()
    expect(await isExist(TEMP_DIR + '/out.txt')).toBe(false)
  })

  it('显式指定同一目录时也使用副本名', async () => {
    const src = TEMP_DIR + '/file.txt'
    await write(src, 'a')
    await copy(src, TEMP_DIR + '/./')
    expect(await read(TEMP_DIR + '/file.copy.txt')).toBe('a')
  })
})
