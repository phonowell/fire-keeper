import type fg from 'fast-glob'

import { exclusions, isListed, markListed, matchPaths, prepareSources } from './internal/sources.js'
import type { ListSource } from './internal/sources.js'

type Options = fg.Options & { literal?: boolean; stats?: false; objectMode?: false }

/**
 * Find files using glob patterns with caching support
 * @param input - Glob pattern(s) or cached result
 * @param options - Path options. Set literal to disable matching, including for nonexistent names.
 * Recursive operations on the returned list retain exclusions, ignore patterns and dot filtering.
 * @returns Promise resolving to array of matching file paths
 * @example
 * glob('src/*.ts')                           // All .ts files in src/
 * glob(['**\/*.js', '!node_modules'])        // JS files excluding node_modules
 * glob('src/**\/*', { onlyDirectories: true }) // Directories only
 */
const main = async (input: string | string[], options?: Options): Promise<ListSource> => {
  if (options?.stats || options?.objectMode) throw new TypeError('glob: expected path-only options')
  if (isListed(input)) return input
  if (!input || !input.length) return markListed([])

  const { literal, ...settings } = options ?? {}
  const sources = await prepareSources(input, literal)
  const patterns = sources.map((item) => item.pattern)
  const ignore = [...(settings.ignore ?? [])]
  const relative = ignore.filter(
    (pattern) => !pattern.startsWith('**/') && !pattern.startsWith('/') && !pattern.startsWith('!'),
  )
  for (const item of await prepareSources(relative)) ignore.push(item.pattern)
  const result = markListed(await matchPaths(patterns, { ...settings, ignore }))
  for (const item of sources) if (item.exclude) ignore.push(item.pattern.slice(1))
  const {
    dot = true,
    caseSensitiveMatch,
    braceExpansion,
    extglob,
    globstar,
    baseNameMatch,
  } = settings
  if (ignore.length || !dot)
    exclusions.set(result, {
      ignore,
      dot,
      caseSensitiveMatch,
      braceExpansion,
      extglob,
      globstar,
      baseNameMatch,
    })
  return result
}

export default main
