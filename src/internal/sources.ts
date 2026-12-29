import { lstat } from 'node:fs/promises'
import { dirname } from 'node:path'

import fg from 'fast-glob'

import normalizePath from '../normalizePath.js'
import toArray from '../toArray.js'
import literalPath from './literalPath.js'

export type ListSource = string[] & { __IS_LISTED_AS_SOURCE__: true }

export const isListed = (input: string | string[]): input is ListSource =>
  Array.isArray(input) &&
  '__IS_LISTED_AS_SOURCE__' in input &&
  input.__IS_LISTED_AS_SOURCE__ === true

type Filters = Pick<
  fg.Options,
  'ignore' | 'caseSensitiveMatch' | 'dot' | 'braceExpansion' | 'extglob' | 'baseNameMatch'
>
const exclusions = new WeakMap<string[], Filters>()
export const listFilters = (input: string | string[]) =>
  Array.isArray(input) ? exclusions.get(input) : undefined

export const markListed = (
  paths: string[],
  {
    dot = true,
    caseSensitiveMatch,
    braceExpansion,
    extglob,
    baseNameMatch,
    globstar,
  }: fg.Options = {},
  ignore: string[] = [],
): ListSource => {
  if (ignore.length || !dot) {
    // Internal /** must recurse even when user wildcards only match one segment.
    exclusions.set(paths, {
      ignore:
        globstar === false
          ? ignore.map((pattern) => pattern.replace(/(?<!\\)\*{2,}/gu, '*'))
          : ignore,
      dot,
      caseSensitiveMatch,
      braceExpansion,
      extglob,
      baseNameMatch,
    })
  }
  return Object.assign(paths, { __IS_LISTED_AS_SOURCE__: true as const })
}

// Keep an existing directory such as "vol[1]" literal even before a wildcard.
const patternStart = async (path: string) => {
  for (const { 0: part, index } of path.matchAll(/[^/]+/gu)) {
    if (fg.posix.escapePath(part) === part) continue
    if (/[*?]/u.test(part)) return index
    try {
      await lstat(path.slice(0, index + part.length))
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException
      if (code === 'ENOENT' || code === 'ENOTDIR') return index
      throw error
    }
  }
  return path.length
}

export const prepareSource = async (input: string, literal = false) => {
  const normalized = literal ? literalPath(input) : normalizePath(input)
  const exclude = normalized.startsWith('!')
  const path = exclude ? normalized.slice(1) : normalized
  const escaped = path && fg.posix.escapePath(path)
  const start = literal || escaped === path ? path.length : await patternStart(path)
  const pattern =
    start === path.length ? escaped : fg.posix.escapePath(path.slice(0, start)) + path.slice(start)
  return {
    path,
    pattern: exclude ? '!' + pattern : pattern,
    exclude,
    dynamic: start < path.length,
    dir: dirname(path.slice(0, start + 1)),
  }
}

export const prepareSources = async (input: string | string[], literal = isListed(input)) => {
  const items = await Promise.all(toArray(input).map((path) => prepareSource(path, literal)))
  return items.filter((item) => item.path)
}

// glob-parent treats even an escaped trailing enclosure as a directory.
// A one-character class keeps the final delimiter in the filename matcher.
const filePattern = (pattern: string) =>
  pattern.endsWith('\\]') || pattern.endsWith('\\}')
    ? pattern.slice(0, -2) + '[' + pattern.slice(-2) + ']'
    : pattern

export const matchPaths = (patterns: string[], options: fg.Options = {}) =>
  fg(patterns.map(filePattern), { absolute: true, dot: true, ...options })

export const expandFiles = async (
  inputs: Awaited<ReturnType<typeof prepareSources>>,
  filters: Filters = {},
) => {
  const patterns = await Promise.all(
    inputs.map(async ({ path, dynamic, pattern, exclude }) => {
      if (dynamic || exclude) return pattern
      const stats = await lstat(path).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error
        return undefined
      })
      return stats?.isDirectory() ? pattern + '/**' : pattern
    }),
  )
  return matchPaths(patterns, { ...filters, onlyFiles: true, followSymbolicLinks: false })
}
