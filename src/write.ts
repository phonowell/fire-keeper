import fse from 'fs-extra'

import echo from './echo.js'
import normalizePath from './normalizePath.js'
import wrapList from './wrapList.js'

type Options = Extract<fse.WriteFileOptions, object> & {
  echo?: boolean
}

/**
 * Write content to file with automatic type handling and path creation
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
  const { echo: shouldEcho = true, ...fseOptions } = opts

  await fse.outputFile(normalizePath(source), await serialize(content), fseOptions)
  if (shouldEcho) echo('write', `wrote **${wrapList(source)}**`)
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
