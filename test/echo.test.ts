import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import echo, { renderPath } from '../src/echo.js'
import home from '../src/home.js'
import root from '../src/root.js'

describe('echo', () => {
  let logSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    echo.isSilent = false
    echo.isFrozen = false
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => void 0)
  })

  afterEach(() => {
    logSpy.mockRestore()
  })

  it('基本输出与空字符串不输出', () => {
    expect(echo('hello')).toBe('hello')
    expect(logSpy).toHaveBeenCalled()
    expect(echo('info', '消息')).toBe('消息')
    expect(logSpy).toHaveBeenCalled()
    logSpy.mockClear()
    echo('')
    expect(logSpy).not.toHaveBeenCalled()
  })

  it('isSilent为true时不输出', () => {
    echo.isSilent = true
    expect(echo('静默内容')).toBe('静默内容')
    expect(logSpy).not.toHaveBeenCalled()
  })

  it('pause/resume控制输出', () => {
    echo.pause()
    echo('暂停后内容')
    expect(logSpy).not.toHaveBeenCalled()
    echo.resume()
    echo('恢复后内容')
    expect(logSpy).toHaveBeenCalled()
  })

  it('freeze冻结输出（异步）', async () => {
    await echo.freeze(() => {
      echo('冻结期间内容')
      expect(logSpy).not.toHaveBeenCalled()
      return Promise.resolve('done')
    })
    echo('冻结结束内容')
    expect(logSpy).toHaveBeenCalled()
  })

  it('whisper临时静默输出（异步）', async () => {
    await echo.whisper(() => {
      echo('whisper内容')
      expect(logSpy).not.toHaveBeenCalled()
      return Promise.resolve('ok')
    })
    echo('whisper结束内容')
    expect(logSpy).toHaveBeenCalled()
  })

  it('只缩写完整路径段，切换目录后使用新的工作目录', () => {
    const cwd = root()
    expect(renderPath(cwd)).toBe('.')
    expect(renderPath(cwd + '/a')).toBe('./a')
    expect(renderPath(cwd + '-copy/a')).not.toBe('.-copy/a')
    expect(renderPath(home() + '-copy')).toBe(home() + '-copy')
    const spy = vi.spyOn(process, 'cwd').mockReturnValue(cwd + '/sub')
    try {
      expect(renderPath(cwd + '/sub/a')).toBe('./a')
    } finally {
      spy.mockRestore()
    }
  })

  it('支持自定义类型标签', () => {
    expect(echo('custom-type', '自定义内容')).toBe('自定义内容')
    expect(logSpy).toHaveBeenCalled()
  })

  it('异步静默不会影响并发兄弟任务，先结束的回调不能恢复其他任务', async () => {
    const gate = Promise.withResolvers<void>()
    const waiting = echo.whisper(async () => {
      await gate.promise
      echo('still muted')
      return echo.isSilent
    })
    const sibling = echo.freeze(async () => {
      await Promise.resolve()
      echo.resume()
      return [echo.isFrozen, echo.isSilent]
    })
    echo('visible')
    expect(await sibling).toEqual([true, true])
    gate.resolve()
    expect(await waiting).toBe(true)
    expect(logSpy).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('visible'))
    expect(echo.isSilent).toBe(false)
  })

  it('重叠的已启动 Promise 全部结束才恢复全局输出', async () => {
    const first = Promise.withResolvers<void>()
    const last = Promise.withResolvers<void>()
    const one = echo.freeze(first.promise)
    const two = echo.whisper(last.promise)
    first.resolve()
    await one
    const during = echo.isSilent
    last.resolve()
    await two
    expect(during).toBe(true)
    expect(echo.isSilent).toBe(false)
    expect(echo.isFrozen).toBe(false)
  })

  it('冻结范围内嵌套静默失败后仍保持冻结', async () => {
    await echo.freeze(async () => {
      await expect(
        echo.whisper(async () => {
          throw new Error('nested')
        }),
      ).rejects.toThrow('nested')
      echo.resume()
      expect(echo.isSilent).toBe(true)
      expect(echo.isFrozen).toBe(true)
    })
    expect(echo.isSilent).toBe(false)
  })

  it('freeze/whisper支持Promise直接传入', async () => {
    await echo.freeze(Promise.resolve('freeze-promise'))
    await echo.whisper(Promise.resolve('whisper-promise'))
  })

  it('freeze 失败后应恢复状态', async () => {
    await expect(echo.freeze(Promise.reject(new Error('freeze failed')))).rejects.toThrow(
      'freeze failed',
    )
    expect(echo.isFrozen).toBe(false)
    expect(echo.isSilent).toBe(false)
  })

  it('whisper 失败后应恢复原始状态', async () => {
    echo.isSilent = true
    await expect(echo.whisper(Promise.reject(new Error('whisper failed')))).rejects.toThrow(
      'whisper failed',
    )
    expect(echo.isFrozen).toBe(false)
    expect(echo.isSilent).toBe(true)
  })
})
