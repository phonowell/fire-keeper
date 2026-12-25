import { open, stat } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'

import echo from './echo.js'
import flatten from './flatten.js'
import literalPath from './internal/literalPath.js'

type EchoOption = { echo?: boolean }
type Source = string | string[]

const readBlock = async (file: FileHandle, buffer: Buffer, offset: number, length: number) => {
  let filled = 0
  while (filled < length) {
    const { bytesRead } = await file.read(buffer, filled, length - filled, offset + filled)
    if (!bytesRead) return false
    filled += bytesRead
  }
  return true
}

/**
 * Compare non-empty files by literal path in bounded memory
 * @param args - File paths to compare (minimum 2 required); optional trailing { echo? }
 * @returns Promise resolving to true if all files have identical content
 * @example
 * await isSame('file1.txt', 'file2.txt')     // Compare two files
 * await isSame(['v1.txt', 'v2.txt'], 'v3.txt')  // Compare arrays with single
 */
function isSame(...args: [...Source[], EchoOption]): Promise<boolean>
function isSame(...args: Source[]): Promise<boolean>
async function isSame(...args: (Source | EchoOption)[]): Promise<boolean> {
  const last = args.at(-1)
  const options = typeof last === 'object' && !Array.isArray(last) ? last : undefined
  const paths = flatten(args)
    .filter((item): item is string => typeof item === 'string')
    .map(literalPath)
  const first = paths.at(0)
  if (!first || paths.length < 2 || paths.includes('')) return false

  try {
    const info = await stat(first)
    if (!info.isFile() || !info.size) return false
    const left = Buffer.allocUnsafe(Math.min(64 * 1024, info.size))
    const right = Buffer.allocUnsafe(left.length)
    await using reference = await open(first, 'r')
    for (const path of paths.slice(1)) {
      const other = await stat(path)
      if (!other.isFile() || other.size !== info.size) return false
      await using candidate = await open(path, 'r')
      for (let offset = 0; offset < info.size; offset += left.length) {
        const length = Math.min(left.length, info.size - offset)
        const complete = await Promise.all([
          readBlock(reference, left, offset, length),
          readBlock(candidate, right, offset, length),
        ])
        if (!complete.every(Boolean) || !left.subarray(0, length).equals(right.subarray(0, length)))
          return false
      }
    }
    return true
  } catch (error) {
    const { code, path } = error as NodeJS.ErrnoException
    if (code !== 'ENOENT' && code !== 'ENOTDIR') throw error
    if (options?.echo !== false) echo('isSame', `**${path ?? ''}** not found`)
    return false
  }
}

export default isSame
