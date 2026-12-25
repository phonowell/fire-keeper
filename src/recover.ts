import { rename } from 'node:fs/promises'
import { basename } from 'node:path'

import echo from './echo.js'
import createEntryKey, { conflictKey } from './internal/entryKey.js'
import { isListed, matchPaths, prepareSource, prepareSources } from './internal/sources.js'
import runConcurrent from './runConcurrent.js'
import wrapList from './wrapList.js'

type Options = {
  concurrency?: number
  literal?: boolean
  echo?: boolean
}

/**
 * Restore regular .bak files. Exclusions apply to original names and recursive patterns skip directory links.
 * @param source - File path(s) to recover (without .bak extension)
 * @param options - { concurrency?, echo?, literal? }. Set literal to disable pattern matching.
 * @example
 * await recover('config.json')        // Restores from config.json.bak
 * await recover(['*.txt'], { concurrency: 2 })
 */
const recover = async (
  source: string | string[],
  { concurrency = 5, literal = false, echo: shouldEcho = true }: Options = {},
): Promise<void> => {
  const inputs = await prepareSources(source, literal || isListed(source))
  const patterns = await Promise.all(
    inputs.map(async ({ pattern, path, dynamic, exclude }) => {
      let backup = pattern + '.bak'
      if (dynamic) {
        if (pattern.endsWith('/**')) backup = pattern + '/*.bak'
        else backup = (exclude ? '!' : '') + (await prepareSource(path + '.bak')).pattern
      }
      return exclude ? [backup, pattern + '/**/*'] : [backup]
    }),
  )
  const matches = await matchPaths(patterns.flat(), { onlyFiles: true, followSymbolicLinks: false })
  const listSource = matches.filter((file) => {
    const name = basename(file).slice(0, -4)
    return name && name !== '.' && name !== '..'
  })

  if (!listSource.length) {
    if (shouldEcho) echo('recover', `no files found matching ${wrapList(source)}`)

    return
  }

  const key = createEntryKey()
  const backups = new Map(
    await runConcurrent(
      concurrency,
      listSource.map((src) => async () => [await key(src), src] as const),
    ),
  )
  const keys = new Set(Array.from(backups.keys(), conflictKey))
  if (keys.size !== backups.size) throw new Error('recover: ambiguous backup paths')
  for (const path of keys) {
    if (keys.has(path.slice(0, -4))) throw new Error('recover: a destination overlaps a backup')
  }
  await runConcurrent(
    concurrency,
    Array.from(backups.values(), (src) => () => rename(src, src.slice(0, -4))),
  )

  if (shouldEcho) echo('recover', `recovered ${wrapList(source)}`)
}

export default recover
