import { addAbortListener } from 'node:events'
import { createReadStream, createWriteStream } from 'node:fs'
import { lstat } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'

import ansis from 'ansis'
import ZipStream from 'zip-stream'

import echo, { renderPath } from './echo.js'
import getBasename from './getBasename.js'
import assertFilename from './internal/assertFilename.js'
import literalPath from './internal/literalPath.js'
import replaceFile, { inspectFile } from './internal/replaceFile.js'
import { listFilters, expandFiles, prepareSources } from './internal/sources.js'
import wrapList from './wrapList.js'

type Options = {
  base?: string
  echo?: boolean
  filename?: string
}

const outside = (path: string) => path === '..' || path.startsWith('..' + sep) || isAbsolute(path)

const commonDirectory = (base: string, dir: string) => {
  while (outside(relative(base, dir))) {
    const parent = dirname(base)
    if (parent === base) throw new Error('zip: sources have no common directory')
    base = parent
  }
  return base
}

const execute = async (
  matches: string[],
  target: string,
  { base, filename, echo: shouldEcho }: Required<Options>,
) => {
  assertFilename(filename, 'zip')
  const output = join(target, filename)
  const previous = await inspectFile(output)
  const sources = await Promise.all(matches.map(async (src) => ({ src, stats: await lstat(src) })))
  const entries = sources
    .filter(
      ({ stats }) =>
        stats.isFile() && (!previous || stats.dev !== previous.dev || stats.ino !== previous.ino),
    )
    .map(({ src, stats }) => {
      const path = relative(base, src)
      if (!path || outside(path)) throw new Error(`zip: source outside base: ${src}`)
      return { src, name: path.split(sep).join('/'), stats }
    })
  if (!entries.length) throw new Error('zip: output is also the only source')
  await replaceFile(
    output,
    async (temporaryFile) => {
      const archive = new ZipStream({ zlib: { level: 9 } })
      const controller = new AbortController()
      const writing = pipeline(archive, createWriteStream(temporaryFile)).catch(
        (error: unknown) => {
          controller.abort(error)
          throw error
        },
      )
      const adding = (async () => {
        const total = entries.reduce((sum, { stats }) => sum + stats.size, 0)
        let processed = 0
        for (const { src, name, stats } of entries) {
          const attributes = { name, date: stats.mtime, mode: stats.mode }
          controller.signal.throwIfAborted()
          const input = createReadStream(src, { signal: controller.signal })
          await appendEntry(archive, input, attributes, controller.signal).finally(() =>
            input.destroy(),
          )

          processed += stats.size
          if (shouldEcho && !echo.isSilent) {
            const progress = total ? Math.round((processed * 100) / total) : 100
            console.log(`${ansis.gray(`${progress}%`)} ${ansis.magenta(renderPath(name))}`)
          }
        }
        archive.finalize()
      })().catch((error: unknown) => {
        archive.destroy()
        throw error
      })

      try {
        await Promise.all([adding, writing])
      } finally {
        await Promise.allSettled([adding, writing])
      }
    },
    previous?.isFile() ? previous.mode : undefined,
  )
}

const appendEntry = (
  archive: ZipStream,
  input: Parameters<ZipStream['entry']>[0],
  attributes: Parameters<ZipStream['entry']>[1],
  signal: AbortSignal,
) =>
  new Promise<void>((resolveEntry, reject) => {
    signal.throwIfAborted()
    const abort = addAbortListener(signal, () => reject(signal.reason))
    archive.entry(input, attributes, (error) => {
      abort[Symbol.dispose]()
      if (error) reject(error)
      else resolveEntry()
    })
  })

/**
 * Archive regular files without following symlinks. Preserve existing archive permissions.
 * @param source The source file or directory.
 * @param target The target directory.
 * @param option Single filename without directories or { base?, filename?, echo? }. Every entry must be under base.
 * @returns Leaves the destination untouched when no files match.
 * @example
 * ```
 * zip('src', 'dist', 'archive.zip')
 * zip('src', 'dist', { base: 'src', filename: 'archive.zip' })
 * zip(['src', 'public'], 'dist', 'archive.zip')
 * zip(['src', 'public'], 'dist', { base: '.', filename: 'archive.zip', echo: false })
 * ```
 */
const zip = async (
  source: string | string[],
  target = '',
  option: string | Options = '',
  ...rest: unknown[]
) => {
  if (rest.length) throw new TypeError('zip: too many arguments — merge { echo } into option')

  const options = typeof option === 'string' ? { filename: option } : option
  const shouldEcho = options.echo ?? true
  const inputs = await prepareSources(source)
  const matches = await expandFiles(inputs, listFilters(source))
  if (!matches.length) {
    if (shouldEcho) echo('zip', `no files found matching ${wrapList(source)}`)
    return
  }

  const dirs = inputs.filter((item) => !item.exclude).map((item) => item.dir)
  if (target && !target.trim()) throw new TypeError('zip: expected a target directory')
  const dir = literalPath(target || dirs.at(0) || '.')
  const base = options.base ? literalPath(options.base) : dirs.reduce(commonDirectory)
  const filename = options.filename || `${getBasename(dir)}.zip`
  await execute(matches, dir, { base, filename, echo: shouldEcho })
  if (shouldEcho) echo('zip', `zipped ${wrapList(source)} to **${dir}**, as **${filename}**`)
}

export default zip
