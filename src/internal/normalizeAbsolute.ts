import { posix, win32 } from 'node:path'

const normalizeAbsolute = (value: string) => {
  const normalized =
    /^[A-Za-z]:\//u.test(value) || value.startsWith('//')
      ? win32.normalize(value).replaceAll('\\', '/')
      : posix.normalize(value)
  return normalized === win32.parse(normalized).root ? normalized : normalized.replace(/\/$/u, '')
}

export default normalizeAbsolute
