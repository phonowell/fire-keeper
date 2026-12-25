import { describe, expect, it, vi } from 'vitest'

import home from '../src/home.js'
import normalizePath from '../src/normalizePath.js'
import root from '../src/root.js'

describe('normalizePath', () => {
  it('仅独立的主目录标记可展开', () => {
    expect(normalizePath('~')).toBe(home())
    expect(normalizePath('~draft.txt')).toBe(root() + '/~draft.txt')
    expect(normalizePath('!~draft.txt')).toBe('!' + root() + '/~draft.txt')
  })

  it('应处理 ~ 开头路径', () => {
    const result = normalizePath('~/docs')
    const homeDir = home()
    expect(result).toBe(`${homeDir}/docs`)
    expect(result.endsWith('/docs')).toBe(true)
  })

  it('应处理 . 开头路径', () => {
    const result = normalizePath('./src')
    const rootDir = root()
    expect(result).toBe(`${rootDir}/src`)
    expect(result.endsWith('/src')).toBe(true)
  })

  it('应处理 .. 开头路径', () => {
    const result = normalizePath('../data')
    // ../data 会解析到上一级目录，所以不会以当前目录开头
    expect(result.includes('data')).toBe(true)
    expect(result.endsWith('/data')).toBe(true)
  })

  it('应处理嵌套多层 ..', () => {
    const result = normalizePath('../../foo/bar')
    // ../../foo/bar 会解析到上两级目录，所以不会以当前目录开头
    expect(result.includes('foo/bar')).toBe(true)
    expect(result.endsWith('/foo/bar')).toBe(true)
  })

  it('应处理 ! 前缀路径', () => {
    const result = normalizePath('!./ignore')
    const rootDir = root()
    expect(result.startsWith('!')).toBe(true)
    expect(result).toBe(`!${rootDir}/ignore`)
    expect(result.endsWith('/ignore')).toBe(true)
  })

  it('应处理混合 ! 和 ~ 前缀', () => {
    const result = normalizePath('!~/docs')
    const homeDir = home()
    expect(result.startsWith('!')).toBe(true)
    expect(result).toBe(`!${homeDir}/docs`)
    expect(result.includes('/docs')).toBe(true)
  })

  it('应处理空字符串', () => {
    expect(normalizePath('')).toBe('')
  })

  it('应处理空白字符串', () => {
    expect(normalizePath('   ')).toBe('')
  })

  it('应处理复杂忽略路径', () => {
    const result = normalizePath('!/')
    expect(result).toBe('!/')
  })

  it('应处理仅 ! 前缀', () => {
    const result = normalizePath('!')
    expect(result.startsWith('!')).toBe(true)
  })

  it('应处理以点开头的隐藏文件', () => {
    const result = normalizePath('.gitignore')
    const rootDir = root()
    expect(result).toBe(`${rootDir}/.gitignore`)
    expect(result.endsWith('/.gitignore')).toBe(true)
  })

  it('应处理以点开头的隐藏目录', () => {
    const result = normalizePath('.claude')
    const rootDir = root()
    expect(result).toBe(`${rootDir}/.claude`)
    expect(result.endsWith('/.claude')).toBe(true)
  })

  it('应处理以点开头的隐藏目录下的路径', () => {
    const result = normalizePath('.claude/skills')
    const rootDir = root()
    expect(result).toBe(`${rootDir}/.claude/skills`)
    expect(result.endsWith('/.claude/skills')).toBe(true)
  })

  it.each(['/', 'C:/', '//server/share/'])('保留根路径 %s', (path) => {
    expect(normalizePath(path)).toBe(path)
  })

  it('跨平台混合分隔符在解析点段前统一', () => {
    expect(normalizePath('a\\b\\..\\file')).toBe(root() + '/a/file')
    expect(normalizePath('C:\\data\\..\\..\\file')).toBe('C:/file')
    expect(normalizePath('\\\\server\\share\\..\\file')).toBe('//server/share/file')
  })

  it('应将 Windows 盘符路径识别为绝对路径', () => {
    expect(normalizePath('C:/Users/test')).toBe('C:/Users/test')
    expect(normalizePath('C:\\Users\\test')).toBe('C:/Users/test')
    expect(normalizePath('d:\\data')).toBe('d:/data')
  })

  it('不应破坏名为 __parent_directory__ 的字面目录', () => {
    const rootDir = root()
    expect(normalizePath('__parent_directory__/x')).toBe(`${rootDir}/__parent_directory__/x`)
    expect(normalizePath('foo/__parent_directory__/bar')).toBe(
      `${rootDir}/foo/__parent_directory__/bar`,
    )
  })

  it.each([
    ['C:/data', 'C:/file'],
    ['//files/share/sub', '//files/share/file'],
  ])('相对路径不能越过 %s 的根', (cwd, expected) => {
    const spy = vi.spyOn(process, 'cwd').mockReturnValue(cwd)
    try {
      expect(normalizePath('../../../file')).toBe(expected)
    } finally {
      spy.mockRestore()
    }
  })
})
