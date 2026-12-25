import echo from './echo.js'
import glob from './glob.js'
import copyEntries from './internal/copyEntries.js'
import wrapList from './wrapList.js'

type Dirname = string | ((dirname: string) => string | Promise<string>)
type Filename = string | ((filename: string) => string | Promise<string>)

type Options = {
  concurrency?: number
  echo?: boolean
  filename?: Filename
}

/**
 * Copy files with concurrent operations and flexible path handling
 * The concurrency limit applies across nested directories. Each file is replaced only after a complete copy.
 * @param source - File path(s) or glob pattern(s)
 * @param target - Target directory or path transform function. If empty uses current dir
 * @param options - Single filename without directories, filename transform, or options object {concurrency?, filename?, echo?}
 * @throws If destinations overlap each other or any source
 * @example
 * copy('src.txt') // Creates src.copy.txt
 * copy('src.txt', 'dist') // Creates dist/src.txt
 * copy('*.ts', 'dist', { filename: f => f.replace('.ts','.js'), echo: false })
 */
const copy = async (
  source: string | string[],
  target?: Dirname,
  options?: Dirname | Options,
  ...rest: unknown[]
): Promise<void> => {
  if (rest.length) throw new TypeError('copy: too many arguments — merge { echo } into options')

  const listSource = await glob(source, {
    followSymbolicLinks: false,
    onlyFiles: false,
  })

  const optionObject = typeof options === 'object' ? options : undefined
  const shouldEcho = optionObject?.echo ?? true

  if (!listSource.length) {
    if (shouldEcho) echo('copy', `no files found matching ${wrapList(source)}`)

    return
  }

  const filename = typeof options === 'object' ? optionObject?.filename : options
  await copyEntries('copy', listSource, optionObject?.concurrency ?? 5, target, filename)

  if (!shouldEcho) return
  const targetInfo = target && typeof target === 'string' ? ` to **${target}**` : ''
  const optionsInfo = options && typeof options === 'string' ? ` as **${options}**` : ''

  echo('copy', `copied ${wrapList(source)}${targetInfo}${optionsInfo}`)
}

export default copy
