import { chmod, lstat, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export const inspectFile = (file: string) =>
  lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    return undefined
  })

const replaceFile = async (
  output: string,
  produce: (file: string) => Promise<void>,
  mode?: number,
  signal?: AbortSignal,
) => {
  const parent = dirname(output)
  await mkdir(parent, { recursive: true })
  const directory = await mkdtemp(join(parent, '.fire-keeper-'))
  const file = join(directory, 'output')
  try {
    await produce(file)
    if (mode !== undefined) await chmod(file, mode & 0o777)
    signal?.throwIfAborted()
    await rename(file, output)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
export default replaceFile
