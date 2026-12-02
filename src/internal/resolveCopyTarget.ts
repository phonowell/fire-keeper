import getName from '../getName.js'
import normalizePath from '../normalizePath.js'

type PathTransform = string | ((name: string) => string | Promise<string>)

const resolveCopyTarget = async (
  source: string,
  target?: PathTransform,
  option?: PathTransform,
) => {
  const { basename, dirname: sourceDir, extname, filename } = getName(source)
  const dir = typeof target === 'function' ? await target(sourceDir) : target || sourceDir
  const fallback = dir === sourceDir ? `${basename}.copy${extname}` : filename
  const name = typeof option === 'function' ? await option(filename) : (option ?? fallback)
  return normalizePath(`${dir}/${name}`)
}

export default resolveCopyTarget
