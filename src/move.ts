import { realpath } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

import fse from 'fs-extra'

import echo from './echo.js'
import glob from './glob.js'
import resolveCopyTarget from './internal/resolveCopyTarget.js'
import remove from './remove.js'
import runConcurrent from './runConcurrent.js'
import wrapList from './wrapList.js'

type Dirname = string | ((dirname: string) => string | Promise<string>)

type Options = {
  concurrency?: number
  echo?: boolean
}

/**
 * Move files/directories using copy-then-remove strategy
 * @param source - Source path(s) to move
 * @param target - Target directory or path generator function
 * @param options - { concurrency?, echo? }
 * @throws If paths resolve to the same destination or a destination overlaps a source
 * @example
 * await move('file.txt', 'archive/')
 * await move(['*.log'], name => `backup/${name}`)
 */
const move = async (
  source: string | string[],
  target: Dirname,
  { concurrency = 5, echo: shouldEcho = true }: Options = {},
) => {
  const sources = await glob(source, { followSymbolicLinks: false, onlyFiles: false })
  if (!sources.length) {
    if (shouldEcho) echo('move', `no files found matching ${wrapList(source)}`)
    return
  }

  const entries = await runConcurrent(
    concurrency,
    sources.map((src) => async () => ({ src, dest: await resolveCopyTarget(src, target) })),
  )
  await validateTargets(
    sources,
    entries.map(({ dest }) => dest),
    concurrency,
  )

  await runConcurrent(
    concurrency,
    entries.map(
      ({ src, dest }) =>
        () =>
          fse.copy(src, dest),
    ),
  )
  await remove(sources, { concurrency, echo: false })
  if (shouldEcho) echo('move', `moved ${wrapList(source)}`)
}

const pathKey = (path: string) =>
  process.platform === 'win32' ? path.replaceAll('\\', '/').toLowerCase() : path

const validateTargets = async (sources: string[], targets: string[], concurrency: number) => {
  const directories = new Map<string, Promise<string>>()
  const resolveDirectory = (dir: string): Promise<string> => {
    const cached = directories.get(dir)
    if (cached) return cached

    const pending = realpath(dir).catch(async (error: unknown) => {
      const parent = dirname(dir)
      if (parent === dir || (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      return join(await resolveDirectory(parent), basename(dir))
    })
    directories.set(dir, pending)
    return pending
  }

  const resolvePaths = (paths: string[]) =>
    runConcurrent(
      concurrency,
      paths.map(
        (path) => async () => pathKey(join(await resolveDirectory(dirname(path)), basename(path))),
      ),
    )
  const sourcePaths = new Set(await resolvePaths(sources))
  const targetPaths = await resolvePaths(targets)
  const seen = new Set<string>()

  for (const target of targetPaths) {
    if (seen.has(target))
      throw new Error(`move: multiple sources map to the same destination: ${target}`)
    seen.add(target)

    let current = target
    while (true) {
      if (sourcePaths.has(current))
        throw new Error(`move: destination overlaps a source: ${target}`)
      const parent = pathKey(dirname(current))
      if (current === parent) break
      current = parent
    }
  }
}

export default move
