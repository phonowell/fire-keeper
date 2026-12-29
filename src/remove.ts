import fs from 'node:fs/promises'

import echo from './echo.js'
import glob from './glob.js'
import { listFilters } from './internal/sources.js'
import { checkRoots, snapshotTree } from './internal/tree.js'
import runConcurrent from './runConcurrent.js'
import wrapList from './wrapList.js'

type Options = {
  concurrency?: number
  echo?: boolean
}

/**
 * Remove files and directories with glob pattern support
 * @param source - Path(s) to remove (files, directories, or patterns)
 * @param options - { concurrency?, echo? }
 * @example
 * remove('temp/file.txt')
 * remove(['logs/*.log', 'cache/'], { concurrency: 3 })
 */
const remove = async (
  source: string | string[],
  { concurrency = 5, echo: shouldEcho = true }: Options = {},
): Promise<void> => {
  const targets = await glob(source, {
    onlyFiles: false,
    followSymbolicLinks: false,
  })

  if (!targets.length) {
    if (shouldEcho) echo('remove', `no files found matching ${wrapList(source)}`)

    return
  }

  checkRoots(targets)
  if (listFilters(targets)) {
    const tree = await snapshotTree(targets, concurrency, 'remove')
    await tree.remove()
  } else
    await runConcurrent(
      concurrency,
      targets.map((src) => () => fs.rm(src, { recursive: true, force: true })),
    )

  if (shouldEcho) echo('remove', `removed ${wrapList(source)}`)
}

export default remove
