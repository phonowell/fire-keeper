import { watch as watchPaths } from 'chokidar'
import fg from 'fast-glob'

import echo from './echo.js'
import glob from './glob.js'
import literalPath from './internal/literalPath.js'
import { listFilters, isListed, expandFiles, prepareSources } from './internal/sources.js'
import toArray from './toArray.js'

type Options = {
  debounce?: number
  echo?: boolean
}

/**
 * Watch files and directories without following symlinks, with a debounced callback
 * @param listSource - Paths to watch; glob patterns are resolved once at start
 * @param callback - Function called on changes with normalized path
 * @param options - { debounce?, echo? }
 * @returns Function to close the watcher
 * @example
 * watch('src', path => console.log('Changed:', path))
 * const stop = watch(['file1.js'], path => {}, { debounce: 500 })
 */
const watch = (
  listSource: string | string[],
  callback: (path: string) => void,
  { debounce: debounceMs = 1e3, echo: shouldEcho = true }: Options = {},
) => {
  let closed = false
  let timer: NodeJS.Timeout | undefined

  const inputs = toArray(listSource).filter(Boolean)
  const listed = isListed(listSource)
  const filters = listFilters(listSource)
  const hasExclusions = filters || (!listed && inputs.some((path) => path.startsWith('!')))
  const literals: string[] = []
  const patterns: string[] = []
  for (const path of inputs) {
    if (hasExclusions || (!listed && fg.isDynamicPattern(path))) patterns.push(path)
    else literals.push(literalPath(path))
  }

  const watcher = watchPaths(literals, { followSymlinks: false })

  if (patterns.length) {
    const matches = hasExclusions
      ? prepareSources(listSource).then((items) => expandFiles(items, filters))
      : glob(patterns, { onlyFiles: false, followSymbolicLinks: false })
    matches
      .then((list) => {
        if (!closed) watcher.add(list)
      })
      .catch((error: Error) => {
        if (!closed && shouldEcho) echo('watch', `Error resolving watch patterns: ${error.message}`)
      })
  }

  watcher.on('error', (error) => {
    if (!closed && shouldEcho)
      echo(
        'watch',
        `Error watching files: ${error instanceof Error ? error.message : String(error)}`,
      )
  })

  watcher.on('change', (path) => {
    if (closed) return
    const normalized = literalPath(path)
    if (debounceMs <= 0) return callback(normalized)
    clearTimeout(timer)
    timer = setTimeout(() => callback(normalized), debounceMs)
  })

  return () => {
    closed = true
    clearTimeout(timer)
    return watcher.close()
  }
}

export default watch
