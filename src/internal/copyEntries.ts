import fs from 'node:fs/promises'
import { dirname, join } from 'node:path'

import getName from '../getName.js'
import runConcurrent from '../runConcurrent.js'
import assertFilename from './assertFilename.js'
import createEntryKey, { conflictKey } from './entryKey.js'
import literalPath from './literalPath.js'
import replaceFile, { inspectFile } from './replaceFile.js'
import { listFilters } from './sources.js'
import { snapshotTree, checkRoots } from './tree.js'

type PathTransform = string | ((name: string) => string | Promise<string>)

const resolveCopyTarget = async (
  source: string,
  operation: 'copy' | 'move',
  target?: PathTransform,
  option?: PathTransform,
) => {
  const { basename, dirname: sourceDir, extname, filename } = getName(source)
  const dir = literalPath(
    typeof target === 'function' ? await target(sourceDir) : target || sourceDir,
  )
  if (!dir) throw new TypeError('Missing destination directory')
  const fallback =
    operation === 'copy' && dir === sourceDir ? `${basename}.copy${extname}` : filename
  const name = typeof option === 'function' ? await option(filename) : (option ?? fallback)
  if (option !== undefined) assertFilename(name, operation)
  return literalPath(`${dir}/${name}`)
}

const validateTargets = async (
  operation: string,
  sources: string[],
  targets: string[],
  concurrency: number,
) => {
  const entryKey = createEntryKey()
  const key = async (path: string) => conflictKey(await entryKey(path))
  const resolvePaths = (paths: string[]) =>
    runConcurrent(
      concurrency,
      paths.map((path) => () => key(path)),
    )
  const sourcePaths = new Set(await resolvePaths(sources))
  const targetPaths = await resolvePaths(targets)
  const destinations = new Set<string>()
  for (const target of targetPaths) {
    if (sourcePaths.has(target) || hasAncestor(target, sourcePaths))
      throw new Error(`${operation}: destination overlaps a source: ${target}`)
    if (destinations.has(target))
      throw new Error(`${operation}: multiple sources map to the same destination: ${target}`)
    destinations.add(target)
  }

  for (const target of destinations) {
    if (hasAncestor(target, destinations))
      throw new Error(`${operation}: overlapping destinations: ${target}`)
  }
  for (const source of sourcePaths) {
    if (hasAncestor(source, destinations))
      throw new Error(`${operation}: destination overlaps a source: ${source}`)
  }
}

const hasAncestor = (path: string, candidates: Set<string>) => {
  let current = path
  while (true) {
    const parent = dirname(current)
    if (parent === current) return false
    if (candidates.has(parent)) return true
    current = parent
  }
}

const copyEntries = async (
  operation: 'copy' | 'move',
  sources: string[],
  concurrency: number,
  target?: PathTransform,
  filename?: PathTransform,
) => {
  if (operation === 'move') checkRoots(sources)
  const tree =
    operation === 'move' || listFilters(sources)
      ? await snapshotTree(sources, concurrency, operation)
      : undefined
  const entries = await runConcurrent(
    concurrency,
    sources.map((src) => async () => ({
      src,
      dest: await resolveCopyTarget(src, operation, target, filename),
    })),
  )
  await validateTargets(
    operation,
    sources,
    entries.map(({ dest }) => dest),
    concurrency,
  )
  if (operation === 'move') await tree?.verify()
  await copyTree(entries, concurrency, tree?.children)
  if (operation === 'move' && tree) {
    await tree.verify()
    await tree.remove()
  }
}

type Entry = { src: string; dest: string }

const copyTree = async (
  roots: Entry[],
  concurrency: number,
  children?: (path: string) => string[],
) => {
  const created: { path: string; mode: number }[] = []
  let level = roots
  try {
    while (level.length) {
      const next: Entry[] = []
      await runConcurrent(
        concurrency,
        level.map(({ src, dest }) => async () => {
          const info = await fs.lstat(src)
          if (info.isFile()) return replaceFile(dest, (tmp) => fs.copyFile(src, tmp))
          if (info.isSymbolicLink())
            return replaceFile(dest, (tmp) => fs.cp(src, tmp, { verbatimSymlinks: true }))
          if (!info.isDirectory()) throw new Error('Unsupported file type: ' + src)
          const existing = await inspectFile(dest)
          if (existing && !existing.isDirectory()) throw new Error('Expected a directory: ' + dest)
          if (!existing) {
            await fs.mkdir(dirname(dest), { recursive: true })
            await fs.mkdir(dest, { mode: 0o700 })
            created.push({ path: dest, mode: info.mode & 0o777 })
          }
          const names = children ? children(src) : await fs.readdir(src)
          const used = new Set<string>()
          for (const name of names) {
            const key = conflictKey(name)
            if (used.has(key)) throw new Error('Ambiguous destination: ' + join(dest, name))
            used.add(key)
            next.push({ src: join(src, name), dest: join(dest, name) })
          }
        }),
      )
      level = next
    }
  } finally {
    for (const { path, mode } of created.reverse()) await fs.chmod(path, mode)
  }
}

export default copyEntries
