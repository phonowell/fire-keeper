import { constants } from 'node:fs'
import type { WriteFileOptions } from 'node:fs'
import { access, mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

import echo from './echo.js'
import literalPath from './internal/literalPath.js'
import replaceFile, { inspectFile } from './internal/replaceFile.js'
import wrapList from './wrapList.js'

type Options = Extract<WriteFileOptions, object> & {
  echo?: boolean
}

/**
 * Write content to file with automatic type handling and path creation
 * Default overwrites replace single-link regular files after writing. Links and custom flags write in place.
 * @param source - File path (directories created if needed)
 * @param content - Content (string, Buffer, Blob, objects auto-stringified)
 * @param options - Encoding string or file writing options (encoding, mode, flag, echo). Null uses defaults
 * @example
 * await write('file.txt', 'Hello world')
 * await write('config.json', { port: 3000 })  // Auto-stringified
 * await write('log.txt', 'data', { echo: false })  // Silent write
 */
const write = async (
  source: string,
  content: unknown,
  options: Options | BufferEncoding | null = {},
  ...rest: unknown[]
): Promise<void> => {
  if (rest.length) throw new TypeError('write: too many arguments — merge { echo } into options')

  const opts: Options =
    typeof options === 'object' && options !== null ? options : { encoding: options }
  const { echo: shouldEcho = true, ...fileOptions } = opts

  const file = literalPath(source)
  const data = await serialize(content)
  const current = await inspectFile(file)
  if (
    (opts.flag !== undefined && opts.flag !== 'w') ||
    (current && (!current.isFile() || current.nlink > 1))
  ) {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, data, fileOptions)
  } else {
    if (current) await access(file, constants.W_OK)
    await replaceFile(file, (tmp) => writeFile(tmp, data, fileOptions), current?.mode, opts.signal)
  }
  if (shouldEcho) echo('write', `wrote ${wrapList(source)}`)
}

const serialize = async (content: unknown): Promise<string | Uint8Array> => {
  if (typeof content === 'string' || content instanceof Uint8Array) return content
  if (content instanceof ArrayBuffer) return new Uint8Array(content)
  if (ArrayBuffer.isView(content))
    return new Uint8Array(content.buffer, content.byteOffset, content.byteLength)
  if (content instanceof Blob) return content.bytes()
  return typeof content === 'object' && content !== null ? JSON.stringify(content) : String(content)
}

export default write
