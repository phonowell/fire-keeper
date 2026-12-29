import { createWriteStream } from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

import echo from './echo.js'
import getFilename from './getFilename.js'
import assertFilename from './internal/assertFilename.js'
import literalPath from './internal/literalPath.js'
import replaceFile, { inspectFile } from './internal/replaceFile.js'

type Options = {
  echo?: boolean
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
        await response.body?.cancel().catch(() => undefined)
        throw new Error(`download: ${response.statusText}`)
      }
      if (!response.body) throw new Error('download: response has no body')
      await pipeline(response.body, createWriteStream(temporaryFile))
    },
    current?.isFile() ? current.mode : undefined,
  )

  if (shouldEcho) {
    echo('download', `downloaded to **${output}**`)
  }
}

export default download
