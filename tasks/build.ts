import { exec, getBasename, glob, read, write } from '../src/index.js'

const main = async () => {
  const [testCode] = await exec('pnpm test')
  if (testCode !== 0) throw new Error(`Tests failed (exit code ${testCode})`)

  const modules = (await glob(['./src/*.ts', '!**/index.ts'])).map(getBasename).sort()
  await makeIndex(modules)

  const [buildCode] = await exec('tsdown')
  if (buildCode !== 0) throw new Error(`tsdown failed (exit code ${buildCode})`)

  await makeApiDoc(modules)
}

const makeApiDoc = async (listModule: string[]) => {
  const sections = [
    '# fire-keeper API',
    '',
    '> Auto-generated from `src/*.ts` JSDoc. Do not edit.',
    '',
  ]

  for (const mod of listModule) {
    const content = await read<string>(`./src/${mod}.ts`)
    if (!content) continue

    const docs = (content.match(/^\/\*\*[\s\S]*?\*\//gm) ?? [])
      .map((block) =>
        block
          .replace(/^\/\*\*|\*\/$/g, '')
          .split('\n')
          .map((line) => line.replace(/^\s*\* ?/, ''))
          .join('\n')
          .trim(),
      )
      .filter(Boolean)
    if (!docs.length) continue

    sections.push(`## ${mod}`, '', docs.join('\n\n'), '')
  }

  await write('./dist/api.md', sections.join('\n'))
}

const makeIndex = async (listModule: string[]) => {
  const content = [
    ...listModule.map((it) => `import ${it} from './${it}.js'`),
    '',
    'export {',
    `  ${listModule.join(',\n  ')},`,
    '}',
    '',
  ].join('\n')

  await write('./src/index.ts', content)
}

export default main
