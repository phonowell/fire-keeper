import { mkdir as createDir } from 'node:fs/promises'

import echo from './echo.js'
import literalPath from './internal/literalPath.js'
import runConcurrent from './runConcurrent.js'
import toArray from './toArray.js'
import wrapList from './wrapList.js'

type Options = {
  concurrency?: number
  echo?: boolean
}

/**
 * Create directories recursively with concurrent support
 * @param source - Directory path(s) to create
 * @param options - { concurrency?, echo? }
 * @example
 * await mkdir('path/to/deep/dir')
 * await mkdir(['dir1', 'dir2'], { concurrency: 3 })
 */
const mkdir = async (
  source: string | string[],
  { concurrency = 5, echo: shouldEcho = true }: Options = {},
): Promise<void> => {
  const patterns = toArray(source).map(literalPath).filter(Boolean)
  if (!patterns.length) return

  await runConcurrent(
    concurrency,
    patterns.map((pattern) => () => createDir(pattern, { recursive: true })),
  )

  if (shouldEcho) echo('mkdir', `created ${wrapList(source)}`)
}

export default mkdir
