import { beforeEach, describe, expect, it, vi } from 'vitest'

import * as fireKeeper from '../src/index.js'
import build from '../tasks/build.js'

vi.mock('../src/index.js', { spy: true })

const exec = vi.mocked(fireKeeper.exec)
const write = vi.mocked(fireKeeper.write)

describe('build', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    write.mockResolvedValue(undefined)
  })

  it('测试失败时终止构建并保留生成文件', async () => {
    exec.mockResolvedValueOnce([1, '', []])

    await expect(build()).rejects.toThrow('Tests failed')
    expect(exec.mock.calls).toEqual([['pnpm test']])
    expect(write).not.toHaveBeenCalled()
  })

  it('打包失败时终止构建并跳过 API 文档生成', async () => {
    exec.mockResolvedValueOnce([0, '', []]).mockResolvedValueOnce([1, '', []])

    await expect(build()).rejects.toThrow('tsdown failed')
    expect(exec.mock.calls).toEqual([['pnpm test'], ['tsdown']])
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledWith('./src/index.ts', expect.any(String))
  })
})
