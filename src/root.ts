import { win32 } from 'node:path'

import normalizeAbsolute from './internal/normalizeAbsolute.js'

/**
 * Get normalized absolute path of current working directory
 * @returns Normalized CWD path with forward slashes
 * @example
 * root() // '/Users/project/src' (Unix) or 'C:/Users/project/src' (Windows)
 */
const root = () => {
  const cwd = process.cwd()
  if (!cwd) throw new Error('Invalid path: path is empty')

  const path = cwd.replace(/\\/g, '/')

  if (/[<>"|?*]/.test(path)) throw new Error('Invalid path: contains forbidden characters')
  if (!win32.isAbsolute(path) || path.split('/').some((part) => part === '.' || part === '..'))
    throw new Error('Invalid path: contains relative path components')
  return normalizeAbsolute(path)
}

export default root
