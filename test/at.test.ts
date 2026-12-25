import { describe, expect, expectTypeOf, it } from 'vitest'

import at from '../src/at.js'

describe('at', () => {
  it('原型属性不是数据，显式同名字段仍可读取', () => {
    expect(at({}, 'constructor')).toBeUndefined()
    expect(at({ nested: {} }, 'nested.toString')).toBeUndefined()
    expect(at({ constructor: false }, 'constructor')).toBe(false)
    expect(at({ nested: { toString: 0 } }, 'nested.toString')).toBe(0)
  })

  it('数组索引与极端边界', () => {
    const arr = [10, 20, 30]
    expect(at(arr, 0)).toBe(10)
    expect(at(arr, 1)).toBe(20)
    expect(at(arr, 2)).toBe(30)
    expect(at(arr, 3)).toBeUndefined()
    expect(at(arr, -1)).toBe(30)
    expect(at(arr, -2)).toBe(20)
    expect(at(arr, -3)).toBe(10)
    expect(at(arr, -4)).toBeUndefined()
    expect(at([], 0)).toBeUndefined()
    expect(at([], -1)).toBeUndefined()
    expect(at(arr, 99999)).toBeUndefined()
    expect(at(arr, -99999)).toBeUndefined()
  })

  it('对象属性与路径访问', () => {
    const obj = { a: { b: { c: 5 } }, x: 1 }
    expect(at(obj, 'a.b.c')).toBe(5)
    expect(at(obj, 'a.b')).toEqual({ c: 5 })
    expect(at(obj, 'a.x')).toBeUndefined()
    expect(at(obj, 'x')).toBe(1)
    expect(at(obj, 'y')).toBeUndefined()
    expect(at(obj, 'a', 'b', 'c')).toBe(5)
    expect(at(obj, 'a', 'b')).toEqual({ c: 5 })
    expect(at(obj, 'a', 'x')).toBeUndefined()
  })

  it('嵌套结构与混合路径', () => {
    const data = [{ x: { y: 1 } }, { x: { y: 2 } }]
    expect(at(data, 0)).toEqual({ x: { y: 1 } })
    const secondItem = data.at(1)
    if (secondItem) expect(at(secondItem, 'x', 'y')).toBe(2)
    expect(at(data, 2)).toBeUndefined()
    const obj = { a: [{ b: { c: 9 } }, { b: { c: 10 } }] }
    expect(at(obj, 'a.0.b.c')).toBe(9)
    expect(at(obj, 'a.1.b.c')).toBe(10)
    expect(at(obj, 'a.2.b.c')).toBeUndefined()
    const mix = {
      a: [{ b: { c: 5, d: { e: 7 } } }, { b: { c: 6, d: { e: 8 } } }],
    }
    expect(at(mix, 'a.0.b.c')).toBe(5)
    expect(at(mix, 'a.1.b.c')).toBe(6)
    expect(at(mix, 'a.2.b.c')).toBeUndefined()
    expect(at(mix, 'a.0.b.d.e')).toBe(7)
    expect(at(mix, 'a.1.b.d.e')).toBe(8)
    expect(at(mix, 'a.0.b.d.x')).toBeUndefined()
  })

  it('空对象与空路径', () => {
    const obj = {}
    expect(at(obj, 'a')).toBeUndefined()
    expect(at(obj, 'a.b')).toBeUndefined()
    const obj2 = { a: 1 }
    expect(at(obj2, 'a', '')).toBe(1)
    expect(at(obj2, '', 'b')).toBeUndefined()
  })

  it('数组嵌套对象与数字字符串键', () => {
    const arr = [{ a: 1 }, { a: 2 }]
    const first = arr.at(0)
    if (first) expect(at(first, 'a')).toBe(1)
    const second = arr.at(1)
    if (second) expect(at(second, 'a')).toBe(2)
    const obj = { '0': 'a', '1': 'b' }
    expect(at(obj, '0')).toBe('a')
    expect(at(obj, '1')).toBe('b')
    expect(at(obj, '2')).toBeUndefined()
  })

  it('特殊字符与点分路径', () => {
    const obj = { '空 格': 99, '!@#': 7 }
    expect(at(obj, '空 格')).toBe(99)
    expect(at(obj, '!@#')).toBe(7)
    const objWithDot = { a: { b: 42 } }
    expect(at(objWithDot, 'a.b')).toBe(42)
  })

  it('数组索引、分段路径与括号语法的类型和结果一致', () => {
    const obj = { items: [{ value: 7 }] }
    const bracket = at(obj, 'items[0].value')
    const dotted = at(obj, 'items.0.value')
    const parts = at(obj, 'items', '0', 'value')
    expectTypeOf(bracket).toEqualTypeOf<number | undefined>()
    expectTypeOf(dotted).toEqualTypeOf<number | undefined>()
    expectTypeOf(parts).toEqualTypeOf<number | undefined>()
    expect([bracket, dotted, parts]).toEqual([7, 7, 7])
    expect(at(obj, 'items[9].value')).toBeUndefined()
  })
})
