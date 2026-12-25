import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'

import { expect, it, vi } from 'vitest'

import exec from '../src/exec.js'

const child = Object.assign(new EventEmitter(), {
  stdout: new PassThrough(),
  stderr: new PassThrough(),
})
vi.mock('node:child_process', () => ({ spawn: () => child }))

it('输出管道失败保留完整行并报告失败', async () => {
  const result = exec('echo example', { silent: true })
  child.stdout.write('before\n')
  child.stdout.emit('error', new Error('pipe failed'))
  child.stdout.end()
  child.stderr.end()
  child.emit('close', 0)
  expect(await result).toEqual([1, 'pipe failed', ['before', 'pipe failed']])
})
