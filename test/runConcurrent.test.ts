import { describe, expect, it, vi } from 'vitest'

import runConcurrent from '../src/runConcurrent.js'

describe('runConcurrent', () => {
  it('调用后修改数组不能替换或追加任务', async () => {
    const gate = Promise.withResolvers<number>()
    const tasks = [() => gate.promise, async () => 2]
    const result = runConcurrent(1, tasks)
    tasks[1] = async () => 3
    tasks.push(async () => 4)
    gate.resolve(1)
    expect(await result).toEqual([1, 2])
  })

  it('稀疏数组启动前拒绝，不执行有效项', async () => {
    const task = vi.fn(async () => 1)
    const tasks = Array<() => Promise<number>>(3)
    tasks[0] = task
    tasks[2] = task
    await expect(runConcurrent(2, tasks)).rejects.toThrow(TypeError)
    expect(task).not.toHaveBeenCalled()
  })

  it('默认等待已启动任务，聚合顺序与完成顺序无关', async () => {
    const gate = Promise.withResolvers<number>()
    const first = new Error('first')
    const second = new Error('second')
    const finished = vi.fn()
    const result = runConcurrent(2, [
      () => gate.promise,
      async () => {
        throw second
      },
      async () => {
        finished()
        gate.reject(first)
        return 3
      },
    ])
    await expect(result).rejects.toMatchObject({ errors: [first, second] })
    expect(finished).toHaveBeenCalledOnce()
  })

  it('快速失败策略不受外部修改影响，运行中的任务继续但不取新任务', async () => {
    const failed = Promise.withResolvers<number>()
    const running = Promise.withResolvers<number>()
    const options = { stopOnError: true }
    const queued = vi.fn(async () => 3)
    const result = runConcurrent(2, [() => failed.promise, () => running.promise, queued], options)
    options.stopOnError = false
    const reason = new Error('fail')
    failed.reject(reason)
    try {
      await expect(result).rejects.toBe(reason)
    } finally {
      running.resolve(2)
      await running.promise
    }
    expect(queued).not.toHaveBeenCalled()
  })

  it('达到并发上限后等待空位，结果仍按输入顺序排列', async () => {
    const first = Promise.withResolvers<number>()
    const second = Promise.withResolvers<number>()
    const started: number[] = []
    const result = runConcurrent(
      2,
      [first.promise, second.promise, Promise.resolve(3)].map((value, index) => () => {
        started.push(index)
        return value
      }),
    )
    expect(started).toEqual([0, 1])
    second.resolve(2)
    await second.promise
    expect(started).toEqual([0, 1, 2])
    first.resolve(1)
    expect(await result).toEqual([1, 2, 3])
  })

  it('应支持并发数大于任务数', async () => {
    const tasks: Array<() => Promise<string>> = [
      () => Promise.resolve('a'),
      () => Promise.resolve('b'),
    ]
    const result = await runConcurrent(5, tasks)
    expect(result).toEqual(['a', 'b'])
  })

  it('同步抛错时快速失败，未启动的任务保持未执行', async () => {
    const queued = vi.fn(async () => 2)
    const reason = new Error('first')
    await expect(
      runConcurrent(
        2,
        [
          () => {
            throw reason
          },
          queued,
        ],
        { stopOnError: true },
      ),
    ).rejects.toBe(reason)
    expect(queued).not.toHaveBeenCalled()
  })

  it('应返回空数组（无任务）', async () => {
    const result = await runConcurrent(3, [])
    expect(result).toEqual([])
  })

  it.each([0, -1, 0.5, Number.NaN, Infinity])('并发数 %s 必须是正整数', async (concurrency) => {
    await expect(runConcurrent(concurrency, [])).rejects.toThrow(TypeError)
  })

  it('聚合全部失败，保留非 Error 和空值', async () => {
    const reasons = [new Error('first'), 'string error', undefined, null, false]
    const result = runConcurrent(
      2,
      reasons.map((reason) => () => Promise.reject(reason)),
    )
    await expect(result).rejects.toBeInstanceOf(AggregateError)
    await expect(result).rejects.toMatchObject({ errors: reasons })
  })
})
