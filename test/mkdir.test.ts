import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import echo from '../src/echo.js'
import isExist from '../src/isExist.js'
import mkdir from '../src/mkdir.js'
import remove from '../src/remove.js'

// 只 mock echo，其他均用真实依赖
vi.mock('../src/echo.js')

const TEMP_DIR = `./temp/mkdir`
describe('mkdir 单元测试', () => {
  beforeEach(async () => {
    await remove(TEMP_DIR)
    await mkdir(TEMP_DIR)
    vi.clearAllMocks()
    vi.mocked(echo).mockImplementation(() => undefined)
  })

  afterEach(async () => {
    await remove(TEMP_DIR)
    vi.restoreAllMocks()
  })

  it.each([
    { input: TEMP_DIR + '/single', dirs: [TEMP_DIR + '/single'] },
    { input: [TEMP_DIR + '/a', TEMP_DIR + '/b'], dirs: [TEMP_DIR + '/a', TEMP_DIR + '/b'] },
    { input: TEMP_DIR + '/nested/a/b', dirs: [TEMP_DIR + '/nested/a/b'] },
    { input: ['', TEMP_DIR + '/valid'], dirs: [TEMP_DIR + '/valid'] },
  ])('创建有效目录 $input', async ({ input, dirs }) => {
    await mkdir(input)
    expect(await isExist(dirs)).toBe(true)
    expect(echo).toHaveBeenCalledWith('mkdir', expect.stringContaining('created'))
  })

  it('无有效路径时应直接返回', async () => {
    await mkdir([])
    expect(echo).not.toHaveBeenCalled()
  })

  it('创建失败时应抛出错误', async () => {
    await expect(mkdir(TEMP_DIR + '/\0invalid')).rejects.toThrow()
  })
})
