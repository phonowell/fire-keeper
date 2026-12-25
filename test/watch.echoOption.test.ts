import { EventEmitter } from 'node:events'

import { afterEach, expect, it, vi } from 'vitest'

import watch from '../src/watch.js'

const watcher = Object.assign(new EventEmitter(), { add: vi.fn(), close: vi.fn() })
vi.mock('chokidar', () => ({ watch: () => watcher }))
vi.mock('../src/glob.js', () => ({ default: async () => ['late.txt'] }))

afterEach(() => {
  watcher.removeAllListeners()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.useRealTimers()
})

it.each([false, undefined])('监听错误遵守 echo=%s', async (echo) => {
  const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
  const stop = watch('file', vi.fn(), { echo })
  watcher.emit('error', new Error('boom'))
  expect(spy).toHaveBeenCalledTimes(echo === false ? 0 : 1)
  await stop()
})

it('连续变更只通知最后一次，关闭后取消下一轮通知', async () => {
  vi.useFakeTimers()
  const notify = vi.fn()
  const stop = watch('file', notify)
  watcher.emit('change', 'first')
  watcher.emit('change', 'last')
  expect(notify).not.toHaveBeenCalled()
  vi.runAllTimers()
  expect(notify).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/\/last$/))
  watcher.emit('change', 'pending')
  await stop()
  vi.runAllTimers()
  expect(notify).toHaveBeenCalledTimes(1)
})

it('关闭后忽略尚未完成的 glob 结果', async () => {
  const stop = watch('*.txt', vi.fn())
  await stop()
  expect(watcher.add).not.toHaveBeenCalled()
})
