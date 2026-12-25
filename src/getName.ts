import path from 'node:path'

export type GetNameResult = {
  basename: string
  dirname: string
  extname: string
  filename: string
}

/**
 * Parse file path into named components
 * @param input - File path to parse
 * @returns Object with basename, dirname, extname, filename
 * @example
 * getName('path/to/file.txt')
 * // => { basename: 'file', dirname: 'path/to', extname: '.txt', filename: 'file.txt' }
 */

const getName = (input: string): GetNameResult => {
  if (!input) throw new Error(`getName/error: empty input`)

  const { name, dir, ext, base } = path.win32.parse(input.replaceAll('\\', '/'))
  return { basename: name, dirname: dir || '.', extname: ext, filename: base }
}

export default getName
