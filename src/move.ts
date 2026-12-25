import echo from './echo.js'
import glob from './glob.js'
import copyEntries from './internal/copyEntries.js'
import wrapList from './wrapList.js'

type Dirname = string | ((dirname: string) => string | Promise<string>)

type Options = {
  concurrency?: number
  echo?: boolean
}

/**
 * Move files/directories using copy-then-remove strategy
 * Only entries selected before target resolution are copied and removed.
 * @param source - Source path(s) to move
 * @param target - Target directory or path generator function
 * @param options - { concurrency?, echo? }
 * @throws If paths resolve to the same destination or a destination overlaps a source
 * @example
 * await move('file.txt', 'archive/')
 * await move(['*.log'], name => `backup/${name}`)
 */
const move = async (
  source: string | string[],
  target: Dirname,
  { concurrency = 5, echo: shouldEcho = true }: Options = {},
) => {
  const sources = await glob(source, { followSymbolicLinks: false, onlyFiles: false })
  if (!sources.length) {
    if (shouldEcho) echo('move', `no files found matching ${wrapList(source)}`)
    return
  }

  await copyEntries('move', sources, concurrency, target)
  if (shouldEcho) echo('move', `moved ${wrapList(source)}`)
}

export default move
