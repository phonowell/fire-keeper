import path from 'node:path'

import home from '../home.js'
import root from '../root.js'
import normalizeAbsolute from './normalizeAbsolute.js'

const literalPath = (input: string) => {
  if (typeof input !== 'string' || !input.trim()) return ''
  let value = input.replaceAll('\\', '/')
  if (value === '~' || value.startsWith('~/')) value = home() + value.slice(1)
  if (!path.win32.isAbsolute(value)) value = root().replace(/\/$/u, '') + '/' + value
  return normalizeAbsolute(value)
}
export default literalPath
