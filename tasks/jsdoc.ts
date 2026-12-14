import { glob, read, write } from '../src/index.js'

const shortDoc = /^([ \t]*)\/\*\*[ \t]*\r?\n[ \t]*\* (?!@)([^\r\n]+?)[ \t]*\r?\n[ \t]*\*\/[ \t]*$/gm

const main = async () => {
  for (const source of await glob('./src/**/*.ts')) {
    const content = await read<string>(source)
    if (!content) continue
    const updated = content.replace(shortDoc, '$1/** $2 */')
    if (updated !== content) await write(source, updated)
  }
}

export default main
