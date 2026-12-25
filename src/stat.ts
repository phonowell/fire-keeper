import type { Stats } from 'node:fs'
import { stat as fileStat } from 'node:fs/promises'

import echo from './echo.js'
import glob from './glob.js'
import wrapList from './wrapList.js'

type Options = {
  literal?: boolean
  echo?: boolean
}

/**
 * Get file/directory status information
 * @param source - File path, directory path, or glob pattern
 * @param options - { echo?, literal? }. Set literal to disable pattern matching.
 * @returns Promise resolving to fs.Stats object or null if not found
 * @example
 * const stats = await stat('file.txt')
 * if (stats?.isFile()) console.log(`Size: ${stats.size}`)
 */
const stat = async (
  source: string,
  { literal = false, echo: shouldEcho = true }: Options = {},
): Promise<Stats | null> => {
  const listSource = await glob(source, { onlyFiles: false, literal })

  const filePath = listSource.at(0)
  if (!filePath) {
    if (shouldEcho) echo('stat', `${wrapList(source)} not found`)

    return null
  }

  return fileStat(filePath)
}

export default stat
