import { expect, it } from 'vitest'

import { apiSection, generateIndex, publicModules } from '../scripts/build.js'

it('从当前规格生成入口，删除或新增模块无需旧入口', () => {
  const row = (name: string) => `- [${name}](./test/${name}.test.ts) 行为`
  for (const name of ['first', 'second']) {
    expect(generateIndex(publicModules(row(name)))).toBe(
      `export { default as ${name} } from './${name}.js'\n`,
    )
  }
})

it('拒绝重复、缺少行为和链接错位的规格条目', () => {
  const row = '- [at](./test/at.test.ts) 取值'
  expect(() => publicModules(row + '\n' + row)).toThrow(/at/)
  expect(() => publicModules('- [at](./test/at.test.ts)')).toThrow()
  expect(() => publicModules(row.replace('/at.', '/run.'))).toThrow()
})

it('API 文档保留单行与多行说明、标签和示例缩进，缺少说明时拒绝构建', () => {
  const source = '/** Short */\nconst x = 1\n/**\n * Example\n * @example\n *   run()\n */'
  expect(apiSection('run', source)).toBe(
    '## run\n\nShort\n\nExample\n@example\n```typescript\n  run()\n```',
  )
  expect(() => apiSection('missing', 'const x = 1')).toThrow(/missing/)
})

it('示例原有围栏不重复，JSDoc 里的递归通配符在文档中可直接复制', () => {
  const source = '/**\n * Files\n * @example\n * ```typescript\n * glob("**\\/*.ts")\n * ```\n */'
  const doc = apiSection('glob', source)
  expect(doc.match(/```/g)).toHaveLength(2)
  expect(doc).toContain('glob("**/*.ts")')
})
