import { createWriteStream } from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as WebReadableStream } from 'node:stream/web'

import echo from './echo.js'
import getFilename from './getFilename.js'
import assertFilename from './internal/assertFilename.js'
import literalPath from './internal/literalPath.js'
import replaceFile, { inspectFile } from './internal/replaceFile.js'

type Options = {
  echo?: boolean
}

const isNodeReadable = (input: unknown): input is Readable => input instanceof Readable

const isWebReadable = (input: unknown): input is WebReadableStream<Uint8Array> =>
  !!input && typeof (input as WebReadableStream<Uint8Array>).getReader === 'function'

const toReadable = async (response: Response): Promise<Readable> => {
  if (!response.body) throw new Error('download: response has no body')

  if (isNodeReadable(response.body)) return response.body
  if (isWebReadable(response.body)) {
    return Readable.fromWeb(response.body as unknown as WebReadableStream<Uint8Array>)
  }

  return Readable.from(Buffer.from(await response.arrayBuffer()))
}

/**
 * Download to a temporary file and replace the destination after the stream completes
 * @param url - Source URL to download from
 * @param dir - Target directory path
 * @param filename - Single filename without directories (auto-detected if omitted)
 * @param options - { echo? }
 * @example
 * download('https://example.com/file.zip', './downloads')
 * download('https://api.com/data', './temp', 'data.json')
 */
const download = async (
  url: string,
  dir: string,
  filename?: string,
  { echo: shouldEcho = true }: Options = {},
): Promise<void> => {
  if (!url) throw new TypeError('download: url is required')
  if (!dir?.trim()) throw new TypeError('download: dir is required')
  const targetFilename = filename ?? getFilename(url.replace(/[?#].*$/u, ''))

  assertFilename(targetFilename, 'download')
  const normalizedDir = literalPath(dir)
  const output = path.join(normalizedDir, targetFilename)
  const current = await inspectFile(output)
  await replaceFile(
    output,
    async (temporaryFile) => {
      const response = await fetch(url)
      if (!response.ok) {
        if (isNodeReadable(response.body)) response.body.destroy()
        else await response.body?.cancel?.().catch(() => undefined)
        throw new Error(`download: ${response.statusText}`)
      }
      await pipeline(await toReadable(response), createWriteStream(temporaryFile))
    },
    current?.isFile() ? current.mode : undefined,
  )

  if (shouldEcho) {
    echo('download', `downloaded to **${output}**`)
  }
}

export default download
