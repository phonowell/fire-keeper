import { win32 } from 'node:path'

const assertFilename = (name: string, operation: string) => {
  if (
    !name ||
    name === '.' ||
    name === '..' ||
    name.includes('\0') ||
    win32.basename(name) !== name
  )
    throw new TypeError(`${operation}: expected a single filename`)
}
export default assertFilename
