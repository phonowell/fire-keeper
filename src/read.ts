import { isUtf8 } from 'node:buffer'
import { readFile } from 'node:fs/promises'

import echo from './echo.js'
import getExtname from './getExtname.js'
import glob from './glob.js'

type ItemExtObject = '.json' | '.yaml' | '.yml'

type ItemExtString = (typeof EXTNAMES)[number]

type Options<R extends boolean = boolean> = {
  literal?: boolean
  echo?: boolean
  raw?: R
}

type Result<T, S extends string, R extends boolean> = R extends true
  ? Buffer
  : T extends undefined
    ? S extends `${string}${ItemExtString}`
      ? string
      : string extends S
        ? unknown
        : S extends `${string}${ItemExtObject}`
          ? unknown
          : string | Buffer
    : T

const EXTNAMES = [
  '.coffee',
  '.css',
  '.html',
  '.js',
  '.md',
  '.pug',
  '.sh',
  '.styl',
  '.ts',
  '.tsx',
  '.txt',
  '.xml',
] as const

const isBinary = (content: Buffer): boolean => {
  if (!isUtf8(content)) return true
  for (const byte of content)
    if (byte <= 8 || (byte >= 14 && byte <= 26) || byte === 127) return true

  return false
}

/**
 * Read file contents with smart format detection and parsing
 * @template T - Expected type of parsed content (for type-safe JSON/YAML parsing)
 * @template S - File path string literal type (for extension inference)
 * @template R - Whether to return raw buffer (true) or parsed content (false)
 * @param {S} source - Path to file to read
 * @param {Object} [options] - Read options
 * @param {boolean} [options.literal=false] - Disable pattern matching
 * @param {boolean} [options.raw=false] - Return raw buffer instead of parsed content
 * @param {boolean} [options.echo] - Silence log output
 * @returns {Promise<Result<T, S, R> | undefined>} Parsed content based on file extension:
 * Text returns a string. JSON and YAML can contain any value. Raw reads return a Buffer.
 */
function read<_T = undefined>(
  source: string,
  options: Options<true> & { raw: true },
): Promise<Buffer | undefined>
function read<T = undefined, S extends string = string, R extends boolean = false>(
  source: S,
  options?: Options<R>,
): Promise<Result<T, S, R> | undefined>
async function read(source: string, options?: Options): Promise<unknown> {
  const shouldEcho = options?.echo ?? true
  const [src] = await glob(source, { onlyFiles: true, literal: options?.literal })
  if (!src) {
    if (shouldEcho) echo('read', `**${source}** not found`)

    return undefined
  }

  const content = await readFile(src)
  if (shouldEcho) echo('read', `read **${source}**`)

  if (options?.raw) return content

  const extname = getExtname(src)

  if (EXTNAMES.includes(extname as ItemExtString)) return String(content)

  if (extname === '.json') return JSON.parse(String(content))

  if (['.yaml', '.yml'].includes(extname)) {
    const { load } = await import('js-yaml')
    return load(content.toString())
  }

  return isBinary(content) ? content : content.toString()
}

export default read
