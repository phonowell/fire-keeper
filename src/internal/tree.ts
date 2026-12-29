import type { Stats } from 'node:fs'
import { lstat, rm, rmdir, unlink } from 'node:fs/promises'
import { basename, dirname, resolve, win32, sep } from 'node:path'

import fg from 'fast-glob'

import runConcurrent from '../runConcurrent.js'
import { inspectFile } from './replaceFile.js'
import { listFilters } from './sources.js'

export const checkRoots = (paths: string[]) => {
  if (paths.some((path) => win32.parse(path).root === path || resolve(path) === resolve('/')))
    throw new Error('remove: refusing to delete a filesystem root')
}

export const removeEmpty = async (dir: string) => {
  try {
    await rmdir(dir)
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException
    if (code !== 'ENOTEMPTY' && code !== 'EEXIST' && code !== 'ENOENT') throw error
  }
}

export const snapshotTree = async (
  paths: string[],
  concurrency: number,
  operation: 'copy' | 'move' | 'remove',
) => {
  const directories = new Map<string, string[]>()
  const files = new Set<string>()
  const original = new Map<string, Stats>()
  const add = (path: string, info: Stats) => {
    const key = resolve(path)
    original.set(key, info)
    if (info.isDirectory()) directories.set(key, [])
    else files.add(key)
  }
  await runConcurrent(
    concurrency,
    paths.map((path) => async () => {
      const info = operation === 'remove' ? await inspectFile(path) : await lstat(path)
      if (info) add(path, info)
    }),
  )
  if (directories.size) {
    const patterns = Array.from(
      directories.keys(),
      (dir) => fg.posix.escapePath(dir.split(sep).join('/')) + '/**',
    )
    const entries = await fg(patterns, {
      dot: true,
      ...listFilters(paths),
      onlyFiles: false,
      stats: true,
      followSymbolicLinks: false,
      concurrency,
    })
    const roots = new Set(original.keys())
    for (const entry of entries) {
      if (!entry.stats) throw new Error('Missing stats: ' + entry.path)
      add(entry.path, entry.stats)
    }
    for (const path of original.keys()) {
      const parent = directories.get(dirname(path))
      if (parent) parent.push(basename(path))
      else if (!roots.has(path)) throw new Error('Missing parent in snapshot: ' + path)
    }
  }
  return {
    children: (path: string) => {
      const names = directories.get(resolve(path))
      if (!names) throw new Error('Directory changed: ' + path)
      return names
    },
    verify: () =>
      runConcurrent(
        concurrency,
        Array.from(original, ([path, before]) => async () => {
          const now = await lstat(path)
          if (
            before.dev !== now.dev ||
            before.ino !== now.ino ||
            (!before.isDirectory() &&
              (before.size !== now.size ||
                before.ctimeMs !== now.ctimeMs ||
                before.mtimeMs !== now.mtimeMs))
          )
            throw new Error('move: source changed: ' + path)
        }),
      ),
    remove: async () => {
      await runConcurrent(
        concurrency,
        Array.from(
          files,
          (file) => () => (operation === 'remove' ? rm(file, { force: true }) : unlink(file)),
        ),
      )
      for (const dir of [...directories.keys()].sort((a, b) => b.length - a.length))
        await removeEmpty(dir)
    },
  }
}
