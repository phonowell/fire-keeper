import fs, { lstat, symlink } from 'node:fs/promises'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import glob from '../src/glob.js'
import isExist from '../src/isExist.js'
import mkdir from '../src/mkdir.js'
import remove from '../src/remove.js'
import write from '../src/write.js'

const TEMP_DIR = './temp/remove'

const tempFile = (name: string) => `${TEMP_DIR}/${name}`

describe('remove', () => {
  beforeEach(async () => {
    await remove(TEMP_DIR)
    await mkdir(TEMP_DIR)
  })
  afterEach(async () => {
    await remove(TEMP_DIR)
  })

  it('带过滤条件的列表可重复删除，缺失项不阻止删除其余文件', async () => {
    const a = tempFile('a')
    const b = tempFile('b')
    await write(a, 'a')
    await write(b, 'b')
    const listed = await glob([a, b], { ignore: ['**/unrelated'] })
    await fs.unlink(a)
    await remove(listed)
    expect(await isExist(b)).toBe(false)
    await remove(listed)
  })

  it('关闭 globstar 仍删除深层文件并保留隐藏项', async () => {
    const tree = tempFile('tree')
    await write(tree + '/sub/deep/file', 'delete')
    await write(tree + '/sub/.hidden', 'keep')
    const listed = await glob(tree, { onlyFiles: false, globstar: false, dot: false })
    await remove(listed)
    expect(await isExist(tree + '/sub/deep')).toBe(false)
    expect(await isExist(tree + '/sub/.hidden')).toBe(true)
  })

  it('复用目录列表保留 ignore、隐藏项和不区分大小写的排除条件', async () => {
    const tree = tempFile('selected')
    for (const name of ['keep.txt', 'visible.txt', '.hidden', 'sub/keep.TXT', 'sub/other'])
      await write(tree + '/' + name, 'data')
    const ignore = ['**/keep.txt', tree + '/sub/other']
    const listed = await glob(tree, {
      onlyFiles: false,
      ignore,
      dot: false,
      caseSensitiveMatch: false,
    })
    ignore.length = 0
    await remove(listed)
    expect(await isExist(tree + '/visible.txt')).toBe(false)
    for (const name of ['keep.txt', '.hidden', 'sub/keep.TXT', 'sub/other'])
      expect(await isExist(tree + '/' + name)).toBe(true)
  })

  it('递归处理目录时保留排除的后代', async () => {
    const tree = TEMP_DIR + '/tree'
    await write(tree + '/sub/keep.txt', 'keep')
    await write(tree + '/sub/drop.txt', 'drop')
    const patterns = [tree, '!' + tree + '/**/keep.txt']
    await remove(await glob(patterns, { onlyFiles: false }))
    expect(await isExist(tree + '/sub/keep.txt')).toBe(true)
    expect(await isExist(tree + '/sub/drop.txt')).toBe(false)
  })

  it.each(['/', 'C:/', '//server/share/'])(
    '在任何删除前拒绝列表中的根路径 %s',
    async (rootPath) => {
      const deletion = vi.spyOn(fs, 'rm').mockImplementation(async () => undefined)
      try {
        const listed = Object.assign([tempFile('a.txt'), rootPath], {
          __IS_LISTED_AS_SOURCE__: true,
        })
        await expect(remove(listed)).rejects.toThrow('filesystem root')
        expect(deletion).not.toHaveBeenCalled()
      } finally {
        deletion.mockRestore()
      }
    },
  )

  it('应删除单个文件', async () => {
    const file = tempFile('a.txt')
    await write(file, 'hello')
    expect(await isExist(file)).toBe(true)
    await remove(file)
    expect(await isExist(file)).toBe(false)
  })

  it('应删除多个文件', async () => {
    const files = ['b.txt', 'c.txt'].map(tempFile)
    await Promise.all(files.map((f) => write(f, 'x')))
    for (const f of files) expect(await isExist(f)).toBe(true)
    await remove(files)
    for (const f of files) expect(await isExist(f)).toBe(false)
  })

  it('应删除目录', async () => {
    const dir = tempFile('dir')
    await mkdir(dir)
    await write(`${dir}/d.txt`, 'y')
    expect(await isExist(dir)).toBe(true)
    await remove(dir)
    expect(await isExist(dir)).toBe(false)
  })

  it('应支持通配符批量删除', async () => {
    const files = ['e1.txt', 'e2.txt', 'e3.txt'].map(tempFile)
    await Promise.all(files.map((f) => write(f, 'z')))
    await remove(`${TEMP_DIR}/e*.txt`)
    for (const f of files) expect(await isExist(f)).toBe(false)
  })

  it('无匹配文件时应正常返回', async () => {
    await expect(remove(tempFile('notfound.txt'))).resolves.toBeUndefined()
  })

  it('应支持空数组输入', async () => {
    await expect(remove([])).resolves.toBeUndefined()
  })

  it('应支持重复路径及不存在文件删除', async () => {
    const file = tempFile('dup.txt')
    await write(file, '1')
    await remove([file, file, tempFile('not-exist.txt')])
    expect(await isExist(file)).toBe(false)
  })

  it('应支持并发参数', async () => {
    const files = ['f1.txt', 'f2.txt', 'f3.txt', 'f4.txt'].map(tempFile)
    await Promise.all(files.map((f) => write(f, 'c')))
    await remove(files, { concurrency: 2 })
    for (const f of files) expect(await isExist(f)).toBe(false)
  })

  it('应递归删除多级目录', async () => {
    const dir = tempFile('deep')
    const sub = `${dir}/sub`
    await mkdir(sub)
    await write(`${sub}/deep.txt`, 'deep')
    expect(await isExist(dir)).toBe(true)
    await remove(dir)
    expect(await isExist(dir)).toBe(false)
  })

  it('应删除断链符号链接', async () => {
    const link = tempFile('broken-link')
    const target = tempFile('missing-target')

    try {
      await symlink(target, link)
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException
      if (code && ['EPERM', 'EACCES', 'ENOTSUP', 'EINVAL'].includes(code)) return
      throw error
    }

    const stat = await lstat(link)
    expect(stat.isSymbolicLink()).toBe(true)

    await remove(link)
    await expect(lstat(link)).rejects.toThrow()
  })

  it('删除带方括号的文件不影响相邻文件，字面重试也保持安全', async () => {
    const wanted = tempFile('page[1].txt')
    const other = tempFile('page1.txt')
    await write(wanted, 'one')
    await write(other, 'another')
    await remove(wanted)
    expect(await isExist(wanted)).toBe(false)
    expect(await isExist(other)).toBe(true)
    await remove(await glob(wanted, { literal: true }))
    expect(await isExist(other)).toBe(true)
  })
})
