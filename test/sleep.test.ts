import { beforeEach, describe, expect, it, vi } from 'vitest'

import echo from '../src/echo.js'
import sleep from '../src/sleep.js'

const stripAnsi = (input: unknown) =>
  // oxlint-disable-next-line no-control-regex
  String(input).replace(/\x1b\[[0-9;]*m/g, '')

describe('sleep', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    echo.isSilent = false
    echo.isFrozen = false
  })

  it('超长等待不能溢出为立即完成', async () => {
    vi.useFakeTimers()
    try {
      const done = vi.fn()
      const pending = sleep(2 ** 31 + 9, { echo: false }).then(done)
      await vi.advanceTimersByTimeAsync(2 ** 31 - 1)
      expect(done).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(10)
      await pending
      expect(done).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })
  it('拒绝无法计时的正延迟', async () => {
    await expect(sleep(Infinity)).rejects.toThrow(RangeError)
    await expect(sleep(Number.MAX_VALUE)).rejects.toThrow(RangeError)
  })

  it('默认参数应立即返回，无日志输出', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => void 0)
    await sleep()
    expect(logSpy).not.toHaveBeenCalled()
    logSpy.mockRestore()
  })

  it('正数延迟应等待并输出日志', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => void 0)
    await sleep(50)
    expect(logSpy).toHaveBeenCalled()
    expect(stripAnsi(logSpy.mock.calls.at(0)?.at(0))).toContain('slept 50 ms')
    logSpy.mockRestore()
  })

  it('负数、NaN、0参数应无日志', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => void 0)
    await sleep(-10)
    await sleep(NaN)
    await sleep(0)
    expect(logSpy).not.toHaveBeenCalled()
    logSpy.mockRestore()
  })

  it('浮点数延迟应等待并输出日志', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => void 0)
    await sleep(25.5)
    expect(logSpy).toHaveBeenCalled()
    expect(stripAnsi(logSpy.mock.calls.at(0)?.at(0))).toContain('slept 25.5 ms')
    logSpy.mockRestore()
  })

  it('Promise链式调用应正常工作', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => void 0)
    await sleep(20).then(() => sleep(30))
    logSpy.mockRestore()
  })
})
