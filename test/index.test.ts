import { readFileSync, readdirSync } from 'node:fs'

import { expect, it } from 'vitest'

import { publicModules } from '../scripts/build.js'

const spec = readFileSync('spec.md', 'utf8')
const sources = readdirSync('src')
  .filter((file) => file.endsWith('.ts') && file !== 'index.ts')
  .sort()

it('公开模块和规格逐项对应，不能缺失、重复或残留', () => {
  expect(publicModules(spec).map((name) => name + '.ts')).toEqual(sources)
})

it('验收链接指向现有的测试文件', () => {
  const tests = readdirSync('test')
  for (const [, file] of spec.matchAll(/\]\(\.\/test\/([^)]+)\)/g)) {
    expect(tests).toContain(file)
  }
})
