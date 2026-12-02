import { rename } from 'node:fs/promises'

import echo from './echo.js'
import glob from './glob.js'
import runConcurrent from './runConcurrent.js'
import toArray from './toArray.js'
import wrapList from './wrapList.js'

type Options = {
  concurrency?: number
  echo?: boolean
}

/**
 * Recover files from their .bak backup versions
 * @param source - File path(s) to recover (without .bak extension)
 * @param options - { concurrency?, echo? }
 * @example
 * await recover('config.json')        // Restores from config.json.bak
 * await recover(['*.txt'], { concurrency: 2 })
 */
const recover = async (
  source: string | string[],
  { concurrency = 5, echo: shouldEcho = true }: Options = {},
): Promise<void> => {
  const listSource = await glob(
    toArray(source).map((src) => `${src}.bak`),
    { onlyFiles: true },
  )

  if (!listSource.length) {
    if (shouldEcho) echo('recover', `no files found matching **${wrapList(source)}**`)

    return
  }

  const backups = new Set(listSource)
  const entries = listSource.map((src) => ({ src, dest: src.slice(0, -4) }))
  if (entries.some(({ dest }) => backups.has(dest))) {
    throw new Error('recover: a destination overlaps a backup')
  }

  await runConcurrent(
    concurrency,
    entries.map(
      ({ src, dest }) =>
        () =>
          rename(src, dest),
    ),
  )

  if (shouldEcho) echo('recover', `recovered **${wrapList(source)}**`)
}

export default recover
