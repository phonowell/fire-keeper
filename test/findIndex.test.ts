import { describe, expect, it } from 'vitest'

import findIndex from '../src/findIndex.js'

describe('findIndex', () => {
  it('传递元素、索引和原数组，返回首次匹配位置', () => {
    const list = [undefined, 2, 2]
    expect(
      findIndex(list, (value, index, array) => {
        expect(array).toBe(list)
        expect(value).toBe(list[index])
        return value === 2
      }),
    ).toBe(1)
    expect(findIndex(list, (value) => value === 3)).toBe(-1)
  })

  it('谓词抛出异常应正确传递', () => {
    expect(() =>
      findIndex([1, 2, 3], () => {
        throw new Error('test')
      }),
    ).toThrow('test')
  })
})
