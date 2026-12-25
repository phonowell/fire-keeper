import assert from 'node:assert/strict'
import { readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const publicModules = (spec: string) => {
  const names = new Set<string>()
  for (const line of spec.split(/\r?\n/u)) {
    if (!line.startsWith('- [')) continue
    const name = /^- \[([a-zA-Z_$][\w$]*)\]\(\.\/test\/\1\.test\.ts\)[ \t]+\S/u.exec(line)?.[1]
    assert.ok(name, `Invalid module contract: ${line}`)
    assert.ok(!names.has(name), `Duplicate module: ${name}`)
    names.add(name)
  }
  assert.ok(names.size, 'No module contracts in spec.md')
  return [...names].sort()
}

export const generateIndex = (names: string[]) =>
  names.map((name) => `export { default as ${name} } from './${name}.js'\n`).join('')

const formatExamples = (doc: string) =>
  doc.replace(/^@example[ \t]*\n([\s\S]*?)(?=\n@\w|(?![\s\S]))/gmu, (_match, code: string) => {
    const body = code.trimEnd().replaceAll('**\\/', '**/')
    return '@example\n' + (body.startsWith('```') ? body : '```typescript\n' + body + '\n```')
  })

export const apiSection = (name: string, source: string) => {
  const docs = (source.match(/^\/\*\*[\s\S]*?\*\//gm) ?? [])
    .map((block) =>
      block
        .slice(3, -2)
        .replace(/^[ \t]*\* ?/gm, '')
        .trim(),
    )
    .filter(Boolean)
    .map(formatExamples)
  assert.ok(docs.length, `Missing JSDoc: ${name}`)
  return [`## ${name}`, ...docs].join('\n\n')
}

const verify = async (names: string[]) => {
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
  const root = await import(manifest.name)
  assert.deepEqual(
    Object.keys(manifest.exports).sort(),
    ['.', './package.json', ...names.map((name) => './' + name)].sort(),
    'package.json exports',
  )
  assert.deepEqual(Object.keys(root).sort(), names, 'root exports')
  assert.ok(statSync(manifest.types).size, manifest.types)
  for (const name of names) {
    const subpath = manifest.name + '/' + name
    const entry = await import(subpath)
    assert.equal(typeof root[name], 'function', name)
    assert.equal(entry.default, root[name], subpath)
    assert.ok(statSync(`dist/${name}.d.ts`).size, subpath)
  }

  const sections = names.map((name) => apiSection(name, readFileSync(`src/${name}.ts`, 'utf8')))
  writeFileSync(
    'dist/api.md',
    ['# fire-keeper API', '> Auto-generated from `src/*.ts` JSDoc. Do not edit.', ...sections].join(
      '\n\n',
    ) + '\n',
  )
  console.log(`Verified ${names.length} exports, declarations and API sections`)
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const names = publicModules(readFileSync('spec.md', 'utf8'))
  if (process.argv[2] === 'index') writeFileSync('src/index.ts', generateIndex(names))
  else if (process.argv[2] === 'verify') await verify(names)
  else throw new Error('Expected index or verify')
}
