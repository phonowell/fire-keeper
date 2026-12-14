import glob from 'fast-glob'
import type { Options } from 'fast-glob'

import normalizePath from './normalizePath.js'
import toArray from './toArray.js'

type ListSource = string[] & {
  __IS_LISTED_AS_SOURCE__: true
}

const markListed = (paths: string[]): ListSource =>
  Object.assign(paths, { __IS_LISTED_AS_SOURCE__: true as const })

const isListedAsSource = (input: string | string[] | ListSource): input is ListSource =>
  Array.isArray(input) && !!(input as ListSource).__IS_LISTED_AS_SOURCE__

/**
 * Find files using glob patterns with caching support
 * @param input - Glob pattern(s) or cached result
 * @param options - Search options (absolute, dot, deep, onlyFiles, etc.)
 * @returns Promise resolving to array of matching file paths
 * @example
 * glob('src/*.ts')                           // All .ts files in src/
 * glob(['**\/*.js', '!node_modules'])        // JS files excluding node_modules
 * glob('src/**\/*', { onlyDirectories: true }) // Directories only
 */
const main = async (
  input: string | string[] | ListSource,
  options?: Options,
): Promise<ListSource> => {
  if (isListedAsSource(input)) return input
  if (!input || input.length === 0) return markListed([])

  const patterns = toArray(input).map(normalizePath).filter(Boolean)

  return markListed(await glob(patterns, { absolute: true, dot: true, ...options }))
}

export default main
