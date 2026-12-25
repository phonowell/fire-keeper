import assert from 'node:assert/strict'
import type { Buffer } from 'node:buffer'
import { readFileSync, statSync } from 'node:fs'

import * as fk from 'fire-keeper'
import read from 'fire-keeper/read'
import remove from 'fire-keeper/remove'

const api = readFileSync('node_modules/fire-keeper/dist/api.md', 'utf8')
for (const [name, fn] of Object.entries(fk)) {
  assert.equal((await import('fire-keeper/' + name)).default, fn)
  assert.ok(statSync(`node_modules/fire-keeper/dist/${name}.d.ts`).size)
  assert.ok(api.includes(`## ${name}\n`))
}

await fk.write('sample.txt', 'hello', { echo: false, mode: 0o600 })
const bytes = await read('sample.txt', { raw: true })
assert.ok(bytes)
const raw: Buffer = bytes
assert.equal(raw.toString('utf8'), 'hello')
await fk.write('tree/keep.txt', 'saved', { echo: false })
await fk.write('tree/delete.txt', 'discard', { echo: false })
await fk.write('tree/ignore.txt', 'ignored', { echo: false })
const selected = await fk.glob(['tree', '!tree/keep.txt'], {
  onlyFiles: false,
  ignore: ['tree/ignore.txt'],
})
await remove(selected, { echo: false })
assert.equal(readFileSync('tree/ignore.txt', 'utf8'), 'ignored')
assert.equal(readFileSync('tree/keep.txt', 'utf8'), 'saved')
assert.equal(await fk.isExist('tree/delete.txt'), false)
await fk.write('nested/sub/file.txt', 'new', { echo: false })
await fk.write('out/nested/sub/file.txt', 'old', { echo: false })
await fk.move('nested', 'out', { echo: false })
assert.equal(readFileSync('out/nested/sub/file.txt', 'utf8'), 'new')
assert.equal(await fk.isExist('nested'), false)
await fk.mkdir('!dir', { echo: false })
await fk.write('!dir/!file', 'literal', { echo: false })
assert.equal(readFileSync('!dir/!file', 'utf8'), 'literal')
assert.equal(await fk.isExist('!dir/!file'), true)
await fk.rename('!dir/!file', 'renamed', { echo: false })
await fk.copy('./!dir/renamed', '!out', { echo: false })
assert.equal(await fk.isSame('!dir/renamed', '!out/renamed'), true)
const literal = { literal: true, echo: false }
await fk.write('item1', 'neighbor', { echo: false })
assert.equal(await read('item[1]', literal), undefined)
assert.equal(await fk.stat('item[1]', literal), null)
await fk.write('item[1]', 'saved', { echo: false })
await fk.backup('item[1]', literal)
await fk.write('item[1]', 'new', { echo: false })
await fk.recover('item[1]', literal)
assert.equal(await read('item[1]', literal), 'saved')
assert.equal(readFileSync('item1', 'utf8'), 'neighbor')
await assert.rejects(fk.prompt({ type: 'auto', list: [] }), RangeError)
const jobs = [async () => 1, async () => 2] as const
const ordered: number[] = await fk.runConcurrent(1, jobs)
assert.deepEqual(ordered, [1, 2])
const command = await fk.exec(['echo ready', 'node -e "process.exit(13)"', 'echo skipped'], {
  silent: true,
})
assert.deepEqual(command, [13, 'ready', ['ready']])
const tuple = [1, 'ok'] as const
const unchanged: typeof tuple = fk.toArray(tuple)
assert.equal(tuple, unchanged)
const values: number[] = fk.flatten([1, [2, [3]]])
const item: number | undefined = fk.at({ values }, 'values[1]')
assert.equal(item, 2)
const listed = await fk.glob('sample.txt', { literal: true })
assert.equal(listed.length, 1)
assert.equal(await fk.echo.freeze(async () => fk.echo.isSilent), true)
assert.equal(fk.echo.isSilent, false)
assert.equal(await fk.isSame('sample.txt', 'sample.txt'), true)
console.log(`Verified ${Object.keys(fk).length} installed modules`)
