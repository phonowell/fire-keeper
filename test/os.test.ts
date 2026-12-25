import { afterEach, describe, expect, it } from 'vitest'

import os from '../src/os.js'

describe('os', () => {
  const originalPlatform = process.platform

  afterEach(() => {
    Object.defineProperty(process, 'platform', {
      value: originalPlatform,
      configurable: true,
      writable: true,
    })
  })

  const setPlatform = (value: string | undefined | null) => {
    Object.defineProperty(process, 'platform', {
      value,
      configurable: true,
      writable: true,
    })
  }

  it.each(['darwinning', 'twin', 'linuxish'])('不能用子串猜测平台 %s', (platform) => {
    setPlatform(platform)
    expect(os()).toBe('unknown')
  })

  it('macOS/Darwin 识别', () => {
    setPlatform('darwin')
    expect(os()).toBe('macos')
    setPlatform('Darwin')
    expect(os()).toBe('macos')
    setPlatform('darwin-arm64')
    expect(os()).toBe('macos')
  })

  it('Windows 识别', () => {
    setPlatform('win32')
    expect(os()).toBe('windows')
    setPlatform('WIN32')
    expect(os()).toBe('windows')
    setPlatform('windows')
    expect(os()).toBe('windows')
  })

  it('Linux 识别', () => {
    setPlatform('linux')
    expect(os()).toBe('linux')
    setPlatform('Linux')
    expect(os()).toBe('linux')
  })

  it('未知系统与异常类型', () => {
    setPlatform('freebsd')
    expect(os()).toBe('unknown')
    setPlatform('')
    expect(os()).toBe('unknown')
    setPlatform(undefined)
    expect(os()).toBe('unknown')
    setPlatform(null)
    expect(os()).toBe('unknown')
  })
})
