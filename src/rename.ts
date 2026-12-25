import { rename as renamePath } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import echo from './echo.js'
import assertFilename from './internal/assertFilename.js'
import literalPath from './internal/literalPath.js'

type Options = {
  echo?: boolean
}

/**
 * Rename a file or directory with path normalization
 * @param source - Source path to rename
 * @param target - New name (basename only, not full path)
 * @param options - { echo? }
 * @example
 * rename('old-file.txt', 'new-file.txt')
 * rename('src/', 'backup-src')  // Rename directory
 */
const rename = async (
  source: string,
  target: string,
  { echo: shouldEcho = true }: Options = {},
) => {
  assertFilename(target, 'rename')
  const src = literalPath(source)
  await renamePath(src, join(dirname(src), target))

  if (shouldEcho) echo('rename', `renamed **${source}** as **${target}**`)
}

export default rename
