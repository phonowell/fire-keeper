import { realpath } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

export const conflictKey = (path: string) =>
  process.platform === 'darwin'
    ? path.normalize('NFD').toLowerCase()
    : process.platform === 'win32'
      ? path.toLowerCase()
      : path

// Resolve directory aliases per operation, without following the final symlink.
const createEntryKey = () => {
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

  return async (path: string) => join(await resolveDirectory(dirname(path)), basename(path))
}

export default createEntryKey
