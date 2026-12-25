import { describe, expect, expectTypeOf, it } from 'vitest'

import toArray from '../src/toArray.js'

describe('toArray', () => {
  it('非数组值应包装为单元素数组', () => {
    expect(toArray('a')).toEqual(['a'])
    expect(toArray(1)).toEqual([1])
    expect(toArray({ x: 1 })).toEqual([{ x: 1 }])
  })

  it('只读元组的值和类型保持原样', () => {
    const items = [1, 'ok'] as const
    const result = toArray(items)
    expect(result).toBe(items)
    expectTypeOf(result).toEqualTypeOf<typeof items>()
  })
  it('数组应保持不变', () => {
    expect(toArray([1, 2])).toEqual([1, 2])
    expect(toArray([])).toEqual([])
    expect(toArray(['a'])).toEqual(['a'])
  })
})
