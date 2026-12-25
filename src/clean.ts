import echo from './echo.js'
import getDirname from './getDirname.js'
import glob from './glob.js'
import { inspectFile } from './internal/replaceFile.js'
import { removeEmpty } from './internal/tree.js'
import remove from './remove.js'
import wrapList from './wrapList.js'

type Options = {
  echo?: boolean
}

/**
 * Remove files and their empty parent directories
 * @param source - File paths or glob patterns to clean
 * @param options - { echo? }
 * @example
 * clean('temp/debug.log') // Removes file and empty parent dirs
 * clean(['build/*.tmp'])  // Clean all temp files
 */
const clean = async (
  source: string | string[],
  { echo: shouldEcho = true }: Options = {},
): Promise<void> => {
  const listSource = await glob(source, { onlyFiles: false, followSymbolicLinks: false })

  if (!listSource.length) {
    if (shouldEcho) echo('clean', `no files found matching ${wrapList(source)}`)

    return
  }

  await remove(listSource, { echo: shouldEcho })

  const parents = new Set(listSource.map(getDirname))
  for (const parent of [...parents].sort((a, b) => b.length - a.length)) {
    if ((await inspectFile(parent))?.isDirectory()) await removeEmpty(parent)
  }
}

export default clean
