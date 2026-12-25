import { unlink } from 'node:fs/promises'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import glob from '../src/glob.js'
import mkdir from '../src/mkdir.js'
import remove from '../src/remove.js'
import write from '../src/write.js'

const TEMP_DIR = './temp/glob'

const setupTemp = async () => {
  await mkdir(`${TEMP_DIR}/subdir`)
  await mkdir(`${TEMP_DIR}/subdir2`)
  await write(`${TEMP_DIR}/.dotfile`, 'dot')
  await write(`${TEMP_DIR}/normal.txt`, 'txt')
  await write(`${TEMP_DIR}/subdir/file1.ts`, 'ts')
  await write(`${TEMP_DIR}/subdir/.hidden`, 'hidden')
  await write(`${TEMP_DIR}/subdir2/file2.ts`, 'ts2')
  await write(`${TEMP_DIR}/subdir2/file3.js`, 'js3')
}
const cleanupTemp = async () => {
  await remove(TEMP_DIR)
}

describe('glob', () => {
  beforeAll(setupTemp)
  afterAll(cleanupTemp)

  it.each(['part[1]', 'part{1,2}', 'part[1][2]'])(
    '以括号结尾的文件 %s 可单独匹配并参与排除',
    async (name) => {
      const file = TEMP_DIR + '/' + name
      const neighbor = TEMP_DIR + '/part1'
      await write(file, 'wanted')
      await write(neighbor, 'other')
      try {
        for (const literal of [true, false]) {
          const found = await glob(file, { literal })
          expect(found.map((path) => path.split('/').at(-1))).toEqual([name])
        }
        const withoutNeighbor = await glob([file, neighbor, '!' + neighbor])
        expect(withoutNeighbor.map((path) => path.split('/').at(-1))).toEqual([name])
      } finally {
        await unlink(file)
        await unlink(neighbor)
      }
    },
  )

  it('相对 ignore 可排除绝对化的结果', async () => {
    const selected = await glob(TEMP_DIR + '/subdir2/*', {
      ignore: [TEMP_DIR + '/subdir2/file2.ts'],
    })
    expect(selected.map((path) => path.split('/').at(-1))).toEqual(['file3.js'])
  })

  it('基本模式匹配', async () => {
    const result = await glob('src/*.ts')
    expect(Array.isArray(result)).toBe(true)
    expect(result.some((p) => p.endsWith('src/glob.ts'))).toBe(true)
  })

  it('空输入返回空数组', async () => {
    expect((await glob('')).length).toBe(0)
    expect((await glob([])).length).toBe(0)
  })

  it('空输入返回值不应共享引用', async () => {
    const first = await glob([])
    first.push('mutated' as never)
    const second = await glob([])
    expect(second.length).toBe(0)
    expect(first).not.toBe(second)
  })

  it('无匹配结果返回空数组', async () => {
    const result = await glob(`${TEMP_DIR}/not-exist.*`)
    expect(Array.isArray(result)).toBe(true)
    expect(result.length).toBe(0)
  })

  it('边界情况', async () => {
    expect((await glob([''])).length).toBe(0)
    expect((await glob('not_exist_dir/*')).length).toBe(0)
    const result = await glob(`${TEMP_DIR}/subdir/*[a-z]*.ts`)
    expect(result.length).toBe(1)
    expect(result.at(0)?.endsWith('file1.ts')).toBe(true)
  })

  it('默认只匹配文件，不匹配目录', async () => {
    const result = await glob(`${TEMP_DIR}/subdir`)
    expect(result.length).toBe(0)
  })

  it('使用 onlyFiles: false 可以匹配目录', async () => {
    const result = await glob(`${TEMP_DIR}/subdir`, { onlyFiles: false })
    expect(result.length).toBe(1)
    expect(result.at(0)?.endsWith('/subdir')).toBe(true)
  })

  it('能够匹配隐藏文件', async () => {
    const result = await glob(`${TEMP_DIR}/.dotfile`)
    expect(result.length).toBe(1)
    expect(result.at(0)?.endsWith('.dotfile')).toBe(true)
  })

  it('能够匹配隐藏目录中的文件', async () => {
    const result = await glob(`${TEMP_DIR}/subdir/.hidden`)
    expect(result.length).toBe(1)
    expect(result.at(0)?.endsWith('.hidden')).toBe(true)
  })

  it('使用 onlyFiles: false 可以匹配隐藏目录', async () => {
    const result = await glob(`${TEMP_DIR}/subdir`, { onlyFiles: false })
    expect(result.length).toBe(1)
    expect(result.at(0)?.endsWith('/subdir')).toBe(true)
  })

  it('使用通配符匹配所有文件（包括隐藏文件）', async () => {
    const result = await glob(`${TEMP_DIR}/**/*`)
    expect(result.length).toBeGreaterThan(0)
    expect(result.some((p) => p.includes('.dotfile') || p.includes('.hidden'))).toBe(true)
  })
  it('空结果也能直接复用', async () => {
    const empty = await glob([])
    expect(await glob(empty)).toBe(empty)
  })

  it.each(['part[1]', 'part{1,2}', 'part(1)'])(
    '现存的 %s 目录按字面匹配，目录内仍可使用通配符',
    async (name) => {
      const group = TEMP_DIR + '/' + name
      await write(group + '/x.txt', 'wanted')
      await write(TEMP_DIR + '/part1/x.txt', 'other')
      const found = await glob(group + '/*.txt')
      expect(found.map((p) => p.split('/').at(-2))).toEqual([name])
    },
  )

  it('非字面模式仍支持字符组和花括号，显式字面模式不匹配同名候选', async () => {
    for (const pattern of ['file[12].ts', 'file{1,2}.ts']) {
      const input = TEMP_DIR + '/subdir/' + pattern
      expect(await glob(input)).toHaveLength(1)
      expect(await glob(input, { literal: true })).toHaveLength(0)
    }
  })

  it('不允许对象混入缓存路径', async () => {
    for (const options of [{ stats: true }, { objectMode: true }]) {
      await expect(glob(TEMP_DIR + '/*', options as never)).rejects.toThrow(TypeError)
    }
  })
})
