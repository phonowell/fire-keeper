import { resolve } from 'node:path'
import { PassThrough } from 'node:stream'
import { setImmediate as tick } from 'node:timers/promises'

import type prompts from 'prompts'
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'

import echo from '../src/echo.js'
import prompt from '../src/prompt.js'
import read from '../src/read.js'
import remove from '../src/remove.js'
import write from '../src/write.js'

const inputs: (string | string[])[] = []
vi.mock('prompts', async (importOriginal) => {
  const { default: ask } = await importOriginal<{ default: typeof prompts }>()
  return {
    default: async (question: prompts.PromptObject) => {
      const keys = inputs.shift()
      if (keys === undefined) throw new Error('Unexpected interaction')
      const stdin = new PassThrough()
      const stdout = Object.assign(new PassThrough(), { columns: 100 })
      stdout.resume()
      try {
        const answer = ask({ ...question, stdin, stdout })
        for (const key of keys) {
          await tick()
          stdin.write(key)
        }
        return await answer
      } finally {
        stdin.destroy()
        stdout.destroy()
      }
    },
  }
})

const enter = '\r'
const space = ' '
const down = 'j'

describe('prompt', () => {
  const CACHE_FILE = './temp/cache-prompt.json'

  const sandbox = resolve('temp/prompt')
  beforeEach(async () => {
    await remove(sandbox)
    vi.spyOn(process, 'cwd').mockReturnValue(sandbox)
    echo.isFrozen = false
    echo.isSilent = false
  })

  afterEach(async () => {
    inputs.length = 0
    vi.restoreAllMocks()
    await remove(sandbox)
    echo.isFrozen = false
    echo.isSilent = false
  })

  it('工作目录缺失时不能读入相邻项目的缓存', async () => {
    await write(sandbox + '/app1/temp/cache-prompt.json', {
      secret: { type: 'text', value: 'neighbor' },
    })
    vi.spyOn(process, 'cwd').mockReturnValue(sandbox + '/app[1]')
    inputs.push('mine' + enter)
    await prompt({ type: 'text', id: 'own' })
    expect(await read(CACHE_FILE, { literal: true })).toEqual({
      own: { type: 'text', value: 'mine' },
    })
  })

  it('text 应返回输入值', async () => {
    inputs.push('hello' + enter)
    expect(await prompt({ type: 'text', message: 'name' })).toBe('hello')
  })

  it('text 空提交应返回默认值', async () => {
    inputs.push(enter)
    expect(await prompt({ type: 'text', default: 'dft' })).toBe('dft')
  })

  it('select 应返回选中值', async () => {
    inputs.push(down + enter)
    expect(await prompt({ type: 'select', list: ['dev', 'prod'] })).toBe('prod')
  })

  it('select 应支持对象选项', async () => {
    inputs.push(down + enter)
    const value = await prompt({
      type: 'select',
      list: [
        { title: '开发', value: 1 },
        { title: '生产', value: 2 },
      ],
    })
    expect(value).toBe(2)
  })

  it('select 回车返回默认项的值', async () => {
    inputs.push(enter)
    expect(await prompt({ type: 'select', list: ['a', 'b', 'c'], default: 1 })).toBe('b')
  })

  it('select 负数默认值应从末尾取', async () => {
    inputs.push(enter)
    expect(await prompt({ type: 'select', list: ['a', 'b', 'c'], default: -1 })).toBe('c')
  })

  it('select 默认值可按值匹配', async () => {
    inputs.push(enter)
    expect(await prompt({ type: 'select', list: ['a', 'b', 'c'], default: 'b' })).toBe('b')
  })

  it('select 越界默认值应收敛到末项', async () => {
    inputs.push(enter)
    expect(await prompt({ type: 'select', list: ['a', 'b', 'c'], default: 99 })).toBe('c')
  })

  it('number 应返回数字，空提交回落到 min', async () => {
    inputs.push('7' + enter)
    expect(await prompt({ type: 'number', min: 0, max: 10 })).toBe(7)

    inputs.push(enter)
    expect(await prompt({ type: 'number', min: 3, max: 10 })).toBe(3)
  })

  it('confirm 与 toggle 应返回布尔值', async () => {
    inputs.push('y')
    expect(await prompt({ type: 'confirm' })).toBe(true)

    inputs.push(enter)
    expect(await prompt({ type: 'toggle' })).toBe(false)
  })

  it('multi 应返回数组', async () => {
    inputs.push(space + down + space + enter)
    expect(await prompt({ type: 'multi', list: ['x', 'y', 'z'] })).toEqual(['x', 'y'])
  })

  it('auto 应映射为 autocomplete', async () => {
    inputs.push('b' + enter)
    expect(await prompt({ type: 'auto', list: ['a', 'b'] })).toBe('b')
  })

  it.each([0, false, ''])('自动补全保留值 %j', async (value) => {
    inputs.push(enter)
    expect(await prompt({ type: 'auto', list: [{ title: 'label', value }] })).toBe(value)
  })

  it('自动补全跳过禁用项，按原列表索引定位', async () => {
    const list = [{ title: 'skip', disabled: true, value: 'bad' }, 'first', 'last']
    inputs.push(enter, enter)
    expect(await prompt({ type: 'auto', list })).toBe('first')
    expect(await prompt({ type: 'auto', list, default: 1 })).toBe('first')
  })

  it('粘贴和回车同批到达时不能提交旧选项', async () => {
    const option = { type: 'auto' as const, list: ['one', 'two', 'three'] }
    inputs.push(['TW\r'], ['z\r'], ['t', '\x1b[B', enter])
    expect(await prompt(option)).toBe('two')
    expect(await prompt(option)).toBeUndefined()
    expect(await prompt(option)).toBe('three')
  })

  it('无匹配和 Esc 不提交默认项，也不改变缓存', async () => {
    const option = { id: 'mode', type: 'auto' as const, list: ['alpha', 'beta'] }
    inputs.push('b' + enter, 'z' + enter, '\x1b', enter)
    expect(await prompt(option)).toBe('beta')
    expect(await prompt({ ...option, default: 0 })).toBeUndefined()
    expect(await prompt({ ...option, default: 0 })).toBeUndefined()
    expect(await prompt(option)).toBe('beta')
  })

  it('禁用项不能通过多选的右方向键提交', async () => {
    inputs.push('\x1b[C' + enter)
    expect(
      await prompt({
        type: 'multi',
        list: [
          { title: 'bad', value: 0, disabled: true },
          { title: 'ok', value: 1 },
        ],
      }),
    ).toEqual([1])
  })

  it('单选初始项禁用时回车使用可用项', async () => {
    inputs.push(enter + '\x03')
    expect(
      await prompt({
        type: 'select',
        list: [
          { title: 'bad', value: 0, disabled: true },
          { title: 'ok', value: 1 },
        ],
      }),
    ).toBe(1)
  })

  it('多选默认位置只影响光标，不自动勾选', async () => {
    const option = { type: 'multi' as const, list: ['a', 'b'], default: -1 }
    inputs.push(enter, space + enter)
    expect(await prompt(option)).toEqual([])
    expect(await prompt(option)).toEqual(['b'])
  })

  it('数字默认值与历史答案服从当前范围', async () => {
    const option = { type: 'number' as const, id: 'count', min: 1, max: 10 }
    inputs.push('9' + enter, enter, enter)
    expect(await prompt(option)).toBe(9)
    expect(await prompt({ ...option, max: 3 })).toBe(3)
    expect(await prompt({ ...option, default: -2 })).toBe(1)
    await expect(prompt({ ...option, max: 0 })).rejects.toThrow(RangeError)
  })

  it.each(['auto', 'select', 'multi'] as const)('%s 无可用选项时在交互前拒绝', async (type) => {
    await expect(prompt({ type, list: [] })).rejects.toThrow(RangeError)
    await expect(
      prompt({ type, list: [{ title: 'a', value: 'a', disabled: true }] }),
    ).rejects.toThrow(RangeError)
  })

  it('并发提问按提交顺序执行，不丢失缓存键', async () => {
    const ids = Array.from({ length: 8 }, (_, i) => 'key' + i)
    inputs.push(...ids.map((id) => id + enter))
    const values = await Promise.all(
      ids.map((id) => prompt({ type: 'text', id, default: 'initial' })),
    )
    expect(values).toEqual(ids)
    const cache = await read<Record<string, { value: string }>>(CACHE_FILE)
    expect(ids.map((id) => cache?.[id]?.value)).toEqual(ids)
  })

  it('前一次失败不阻塞已经排队的提问', async () => {
    inputs.push('next' + enter)
    const broken = prompt({ type: 'invalid' } as never)
    const next = prompt({ type: 'text' })
    await expect(broken).rejects.toThrow()
    expect(await next).toBe('next')
  })

  it('带 id 时应写入缓存并在下次作为默认值', async () => {
    inputs.push('cached-value' + enter)
    expect(await prompt({ type: 'text', id: 'ck1' })).toBe('cached-value')

    const cache = await read<Record<string, { type: string; value: unknown }>>(CACHE_FILE)
    expect(cache?.ck1).toEqual({ type: 'text', value: 'cached-value' })

    inputs.push(enter)
    expect(await prompt({ type: 'text', id: 'ck1' })).toBe('cached-value')
  })

  it('缓存 ID 中的点号按原文处理，取消不会清空原值', async () => {
    const option = { type: 'text', id: 'deploy.env' } as const
    inputs.push('prod' + enter, '\x03', enter)
    await prompt(option)
    expect(await prompt(option)).toBeUndefined()
    expect(await prompt(option)).toBe('prod')
  })

  it('显式默认值优先于缓存', async () => {
    inputs.push('old' + enter, enter)
    await prompt({ type: 'text', id: 'name' })
    expect(await prompt({ type: 'text', id: 'name', default: 'new' })).toBe('new')
  })

  it.each(['select', 'auto'] as const)('%s 按内容恢复对象值，返回新列表中的对象', async (type) => {
    const a = { title: 'A', value: { id: 1, env: 'test' } }
    const b = { title: 'B', value: { id: 2, env: 'prod' } }
    const current = { title: 'new', value: { env: 'prod', id: 2 } }
    inputs.push(enter, enter)
    await prompt({ type, id: 'deploy', list: [b, a] })
    expect(await prompt({ type, id: 'deploy', list: [a, current] })).toBe(current.value)
  })

  it('缓存中的数字选项是值，显式数字默认项是索引', async () => {
    const option = { type: 'select' as const, list: [20, 10], id: 'numbers' }
    inputs.push(enter, enter, enter)
    await prompt(option)
    expect(await prompt({ ...option, list: [10, 20] })).toBe(20)
    expect(await prompt({ ...option, default: 1 })).toBe(10)
  })

  it('显式指定选项类型时保留返回类型，允许取消', async () => {
    inputs.push(enter, space + enter)
    const one = await prompt<string>({ type: 'select', list: ['dev'] })
    const many = await prompt<string>({ type: 'multi', list: ['dev'] })
    expectTypeOf(one).toEqualTypeOf<string | undefined>()
    expectTypeOf(many).toEqualTypeOf<string[] | undefined>()
    expect([one, many]).toEqual(['dev', ['dev']])
  })

  it('多选按选项值推断数组类型', async () => {
    inputs.push(space + enter)
    const result = await prompt({ type: 'multi', list: [{ title: 'two', value: 2 }] })
    expectTypeOf(result).toEqualTypeOf<number[] | undefined>()
    expect(result).toEqual([2])
  })

  it('multi 类型不应写缓存', async () => {
    inputs.push(space + enter)
    await prompt({ type: 'multi', id: 'mk1', list: ['x'] })

    const cache = await read<Record<string, unknown>>(CACHE_FILE)
    expect(cache?.mk1).toBeUndefined()
  })

  it('缓存类型不匹配时不应作为默认值', async () => {
    // 存入 text 类型的 'b'；若被误用，select 默认值会指向索引 1
    inputs.push('b' + enter)
    await prompt({ type: 'text', id: 'mix' })

    inputs.push(enter)
    expect(await prompt({ type: 'select', id: 'mix', list: ['a', 'b'] })).toBe('a')
  })

  it('格式化失败后应恢复 echo 状态', async () => {
    const brokenPrompt = prompt as unknown as (input: { type: string }) => Promise<unknown>
    await expect(brokenPrompt({ type: 'invalid' })).rejects.toThrow("invalid type 'invalid'")
    expect(echo.isSilent).toBe(false)
  })

  it('格式化失败后应保留原始静默状态', async () => {
    echo.isSilent = true
    const brokenPrompt = prompt as unknown as (input: { type: string }) => Promise<unknown>
    await expect(brokenPrompt({ type: 'invalid' })).rejects.toThrow()
    expect(echo.isSilent).toBe(true)
  })
})
