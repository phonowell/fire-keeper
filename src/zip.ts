import { addAbortListener } from 'node:events'
import { createReadStream, createWriteStream } from 'node:fs'
import { lstat, mkdtemp, readlink, rename, rm } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'

import ansis from 'ansis'
import fse from 'fs-extra'
import ZipStream from 'zip-stream'

import echo, { renderPath } from './echo.js'
import getBasename from './getBasename.js'
import getDirname from './getDirname.js'
import glob from './glob.js'
import normalizePath from './normalizePath.js'
import toArray from './toArray.js'
import wrapList from './wrapList.js'

type Options = {
  base?: string
  echo?: boolean
  filename?: string
}

type OptionsRequired = Required<Options>

const GLOB_CHARS = /[*?{[!]/

// 所有源的公共父目录：glob 取静态前缀，字面路径取 dirname
const getBase = (listSource: string[]): string => {
  const first = listSource.at(0)
  if (!first) throw new Error('No source provided for zip operation')

  const bases = listSource.map((item) =>
    GLOB_CHARS.test(item)
      ? (item.split(GLOB_CHARS)[0] ?? '').replace(/\/+$/u, '')
      : getDirname(item),
  )

  const segments = bases.map((base) => base.split('/'))
  const head = segments.at(0) ?? []
  let index = 0
  while (segments.every((parts) => parts[index] !== undefined && parts[index] === head[index]))
    index++

  return head.slice(0, index).join('/')
}

const convertToArray = (
  source: string | string[],
  target: string,
  option: string | Options,
): [string[], string, OptionsRequired] => {
  const listSource = toArray(source).map(normalizePath)
  const pathTarget = normalizePath(target || getDirname(listSource.at(0) ?? '').replace(/\*/g, ''))

  const [base, filename, echo] =
    typeof option === 'string'
      ? ['', option, true]
      : [option.base ?? '', option.filename ?? '', option.echo ?? true]

  const finalBase = normalizePath(base || getBase(listSource))
  const finalFilename = filename || `${getBasename(pathTarget)}.zip`

  return [listSource, pathTarget, { base: finalBase, echo, filename: finalFilename }]
}

const execute = async (listSource: string[], target: string, options: OptionsRequired) => {
  const { base, filename } = options

  // 字面目录展开为 /** 模式，否则 glob(onlyFiles) 匹配不到任何文件
  const patterns = await Promise.all(
    listSource.map(async (src) =>
      !GLOB_CHARS.test(src) && (await fse.stat(src).catch(() => undefined))?.isDirectory()
        ? `${src}/**`
        : src,
    ),
  )
  const output = normalizePath(`${target}/${filename}`)
  const matches = await glob(patterns, { onlyFiles: true })
  const sources = matches.filter((src) => relative(output, src) !== '')
  if (matches.length && !sources.length) throw new Error('zip: output is also the only source')

  const entries = await Promise.all(sources.map(async (src) => ({ src, stats: await lstat(src) })))
  await fse.ensureDir(target)
  const temporaryDir = await mkdtemp(join(dirname(output), '.fire-keeper-zip-'))
  const temporaryFile = join(temporaryDir, 'archive.zip')
  const archive = new ZipStream({ zlib: { level: 9 } })
  const controller = new AbortController()
  const writing = pipeline(archive, createWriteStream(temporaryFile)).catch((error: unknown) => {
    controller.abort(error)
    throw error
  })
  const adding = (async () => {
    const total = entries.reduce((sum, { stats }) => sum + stats.size, 0)
    let processed = 0
    for (const { src, stats } of entries) {
      const name = src.replace(base, '').replace(/^\/+/, '')
      const attributes = { name, date: stats.mtime, mode: stats.mode }
      if (stats.isSymbolicLink()) {
        const link = await readlink(src)
        const linkname = relative(dirname(src), resolve(dirname(src), link)).replaceAll('\\', '/')
        await appendEntry(
          archive,
          null,
          { ...attributes, type: 'symlink', linkname },
          controller.signal,
        )
      } else {
        controller.signal.throwIfAborted()
        const input = createReadStream(src, { signal: controller.signal })
        await appendEntry(archive, input, attributes, controller.signal).finally(() =>
          input.destroy(),
        )
      }

      processed += stats.size
      if (options.echo) {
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
    await rename(temporaryFile, output)
  } finally {
    await Promise.allSettled([adding, writing])
    await rm(temporaryDir, { recursive: true, force: true })
  }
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
 * Zip the source to the target.
 * @param source The source file or directory.
 * @param target The target directory.
 * @param option The option: filename string or { base?, filename?, echo? }
 * @example
 * ```
 * zip('src', 'dist', 'archive.zip')
 * zip('src', 'dist', { base: 'src', filename: 'archive.zip' })
 * zip(['src', 'public'], 'dist', 'archive.zip')
 * zip(['src', 'public'], 'dist', { base: 'src', filename: 'archive.zip', echo: false })
 * ```
 */
const zip = async (
  source: string | string[],
  target = '',
  option: string | Options = '',
  ...rest: unknown[]
) => {
  if (rest.length) throw new TypeError('zip: too many arguments — merge { echo } into option')

  const [listSource, pathTarget, options] = convertToArray(source, target, option)
  await execute(listSource, pathTarget, options)

  const optionStr = typeof option === 'object' ? JSON.stringify(option) : String(option)
  if (options.echo) {
    echo('zip', `zipped ${wrapList(source)} to **${target}**, as **${optionStr}**`)
  }
}

export default zip
