import { appendFileSync, writeFileSync } from 'node:fs'
import { symlink } from 'node:fs/promises'
import { resolve } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import glob from '../src/glob.js'
import mkdir from '../src/mkdir.js'
import normalizePath from '../src/normalizePath.js'
import remove from '../src/remove.js'
import watch from '../src/watch.js'
import write from '../src/write.js'

const dir = './temp/watch'
const first = `${dir}/first.txt`
const second = `${dir}/second.txt`

describe('watch', () => {
  beforeEach(async () => {
    await remove(dir)
    await mkdir(dir)
    writeFileSync(first, 'a')
    writeFileSync(second, 'b')
  })

  afterEach(async () => {
    await remove(dir)
  })

  it.each(['tree', 'tree/**/*', 'listed'])('监听 %s 不通过链接报告外部文件', async (pattern) => {
    const tree = dir + '/tree'
    await mkdir(tree)
    const local = tree + '/sub/local.txt'
    await write(local, 'inside')
    await mkdir(dir + '/outside')
    const external = dir + '/outside/second.txt'
    await write(external, 'external')
    await symlink(resolve(dir + '/outside'), tree + '/alias', 'junction')
    const notify = vi.fn()
    const source =
      pattern === 'listed'
        ? await glob(tree, { onlyFiles: false, dot: false, globstar: false })
        : dir + '/' + pattern
    const stop = watch(source, notify, { debounce: 0, echo: false })
    try {
      await vi.waitFor(
        () => {
          if (!notify.mock.calls.length) appendFileSync(local, 'ready')
          expect(notify).toHaveBeenCalledWith(normalizePath(local))
        },
        { timeout: 3000 },
      )
      appendFileSync(external, 'outside')
      await new Promise((resolve) => setTimeout(resolve, 150))
      expect(notify.mock.calls.map(([name]) => name)).not.toContain(
        normalizePath(tree + '/alias/second.txt'),
      )
    } finally {
      await stop()
    }
  })

  it('连续替换同一个文件仍然收到变化', async () => {
    const notify = vi.fn()
    const stop = watch(first, notify, { debounce: 120 })
    try {
      await vi.waitFor(
        () => {
          if (!notify.mock.calls.length) appendFileSync(first, 'ready')
          expect(notify).toHaveBeenCalled()
        },
        { timeout: 3000, interval: 220 },
      )
      for (const value of ['first replacement', 'second replacement']) {
        notify.mockClear()
        await write(first, value)
        await vi.waitFor(() => expect(notify).toHaveBeenCalledWith(normalizePath(first)), {
          timeout: 3000,
        })
      }
    } finally {
      await stop()
    }
  })

  it.each([
    { source: first, changed: first },
    { source: [first, second], changed: first },
    { source: [first, second], changed: second },
    { source: `${dir}/*.txt`, changed: second },
  ])('监听 $source 并报告 $changed 的规范路径', async ({ source, changed }) => {
    const notify = vi.fn()
    const stop = watch(source, notify, { debounce: 0 })
    try {
      await vi.waitFor(
        () => {
          if (!notify.mock.calls.length) appendFileSync(changed, 'x')
          expect(notify).toHaveBeenCalledWith(normalizePath(changed))
        },
        { timeout: 3000 },
      )
    } finally {
      await stop()
    }
    notify.mockClear()
    appendFileSync(changed, 'after close')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(notify).not.toHaveBeenCalled()
  })

  it.each([dir, dir + '/*.txt', dir + '/**', 'listed'])(
    '%s 中的排除项不会触发监听',
    async (source) => {
      const notify = vi.fn()
      const paths =
        source === 'listed'
          ? await glob([dir, '!' + second], { onlyFiles: false })
          : [source, '!' + second]
      const stop = watch(paths, notify, { debounce: 0 })
      try {
        await vi.waitFor(
          () => {
            if (!notify.mock.calls.length) appendFileSync(first, 'ready')
            expect(notify).toHaveBeenCalledWith(normalizePath(first))
          },
          { timeout: 3000 },
        )
        appendFileSync(second, 'ignored')
        await new Promise((resolve) => setTimeout(resolve, 150))
        expect(notify).not.toHaveBeenCalledWith(normalizePath(second))
      } finally {
        await stop()
      }
    },
  )
})
