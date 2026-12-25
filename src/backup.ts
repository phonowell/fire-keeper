import echo from './echo.js'
import copyEntries from './internal/copyEntries.js'
import { isListed, prepareSources, matchPaths } from './internal/sources.js'
import wrapList from './wrapList.js'

type Options = {
  concurrency?: number
  literal?: boolean
  echo?: boolean
}

/**
 * Create .bak copies of regular files. Recursive patterns do not follow directory links.
 * @param source - File paths or glob patterns to backup
 * @param options - { concurrency?, echo?, literal? }. Set literal to disable pattern matching.
 * @example
 * backup('config.json') // Creates config.json.bak
 * backup(['*.ts'], { concurrency: 3 })
 */
const backup = async (
  source: string | string[],
  { concurrency = 5, literal = false, echo: shouldEcho = true }: Options = {},
): Promise<void> => {
  const inputs = await prepareSources(source, literal || isListed(source))
  const listSource = await matchPaths(
    inputs.map((item) => item.pattern),
    { onlyFiles: true, followSymbolicLinks: false },
  )

  if (!listSource.length) {
    if (shouldEcho) echo('backup', `no files found matching ${wrapList(source)}`)

    return
  }

  await copyEntries('copy', listSource, concurrency, '', (filename) => filename + '.bak')

  if (shouldEcho) echo('backup', `backed up ${wrapList(source)}`)
}

export default backup
