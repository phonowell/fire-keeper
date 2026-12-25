import { afterAll, beforeAll, describe, expect, expectTypeOf, it } from 'vitest'

import mkdir from '../src/mkdir.js'
import read from '../src/read.js'
import remove from '../src/remove.js'
import write from '../src/write.js'

describe('read', () => {
  const TEMP_DIR = './temp/read'
  const txtFile = `${TEMP_DIR}/test.txt`
  const jsonFile = `${TEMP_DIR}/test.json`
  const yamlFile = `${TEMP_DIR}/test.yaml`
  const binFile = `${TEMP_DIR}/test.bin`
  const notExistFile = `${TEMP_DIR}/not-exist.txt`

  beforeAll(async () => {
    await mkdir(TEMP_DIR)
    await write(txtFile, 'hello world')
    await write(jsonFile, JSON.stringify({ foo: 'bar' }))
    await write(yamlFile, 'foo: bar')
    await write(binFile, Buffer.from([1, 2, 3, 4]))
  })

  afterAll(async () => {
    await remove(TEMP_DIR)
  })

  it('字面读取不匹配相邻文件', async () => {
    await write(TEMP_DIR + '/p1.txt', 'neighbor')
    expect(await read(TEMP_DIR + '/p[1].txt', { literal: true })).toBeUndefined()
    expect(await read(TEMP_DIR + '/p[1].txt')).toBe('neighbor')
  })

  it('应读取文本文件为字符串', async () => {
    const result = await read(txtFile)
    expect(result).toBe('hello world')
    expect(typeof result).toBe('string')
  })

  it('应读取 JSON 文件为对象', async () => {
    const result = await read(jsonFile)
    expect(result).toEqual({ foo: 'bar' })
    expect(typeof result).toBe('object')
  })

  it('未指定结构的 JSON 可以是标量，显式类型仍可用', async () => {
    const path = `${TEMP_DIR}/scalar.json`
    await write(path, '42')
    const value = await read(path)
    const typed = await read<number>(path)
    expectTypeOf(value).toBeUnknown()
    expectTypeOf(typed).toEqualTypeOf<number | undefined>()
    expect(value).toBe(42)
    expect(typed).toBe(value)
  })

  it('应读取 YAML 文件为对象', async () => {
    const result = await read(yamlFile)
    expect(result).toEqual({ foo: 'bar' })
    expect(typeof result).toBe('object')
  })

  it('应读取二进制文件为 Buffer', async () => {
    const result = await read(binFile)
    expect(Buffer.isBuffer(result)).toBe(true)
    expect(result).toEqual(Buffer.from([1, 2, 3, 4]))
  })

  it('未知扩展名应嗅探内容：文本返回 string，二进制返回 Buffer', async () => {
    const logFile = `${TEMP_DIR}/app.log`
    const envFile = `${TEMP_DIR}/.env`
    const datFile = `${TEMP_DIR}/data.dat`
    const utf8File = `${TEMP_DIR}/note.未知`

    await write(logFile, 'line1\nline2\n')
    await write(envFile, 'KEY=value')
    await write(datFile, Buffer.from([0, 159, 146, 150, 1, 2]))
    await write(utf8File, '中文内容')

    expect(await read(logFile)).toBe('line1\nline2\n')
    expect(await read(envFile)).toBe('KEY=value')
    expect(Buffer.isBuffer(await read(datFile))).toBe(true)
    expect(await read(utf8File)).toBe('中文内容')
  })

  it('未知扩展名不截断跨采样边界的多字节字符', async () => {
    const file = `${TEMP_DIR}/unicode.dat`
    const content = 'x'.repeat(7999) + '汉字'
    await write(file, content)
    const value = await read(file)
    expectTypeOf(value).toEqualTypeOf<Buffer | string | undefined>()
    expect(typeof value).toBe('string')
    expect(value).toBe(content)
  })

  it.each([0, 255])('长文本前缀后出现二进制字节 %i 时保持字节不变', async (byte) => {
    const data = Buffer.concat([Buffer.alloc(9000, 65), Buffer.from([byte])])
    const path = `${TEMP_DIR}/byte-${byte}.dat`
    await write(path, data)
    const value = await read(path)
    expect(Buffer.isBuffer(value)).toBe(true)
    expect(value).toEqual(data)
  })

  it('raw 选项应返回 Buffer', async () => {
    const result = await read(txtFile, { raw: true })
    expectTypeOf(result).toEqualTypeOf<Buffer | undefined>()
    const rawJson = await read(jsonFile, { raw: true })
    expectTypeOf(rawJson).toEqualTypeOf<Buffer | undefined>()
    expect(Buffer.isBuffer(result)).toBe(true)
    expect(result?.toString()).toBe('hello world')
  })

  it('文件不存在应返回 undefined', async () => {
    const result = await read(notExistFile)
    expect(result).toBeUndefined()
  })

  it('应支持 glob 模式匹配', async () => {
    const glob1 = `${TEMP_DIR}/glob1.txt`
    const glob2 = `${TEMP_DIR}/glob2.txt`

    await write(glob1, 'glob1')
    await write(glob2, 'glob2')

    const result = await read(`${TEMP_DIR}/glob*.txt`)
    // read 只返回第一个匹配文件内容，需判断类型
    if (typeof result === 'string') expect(['glob1', 'glob2']).toContain(result)
    else throw new Error('glob 匹配应返回字符串')

    await remove(glob1)
    await remove(glob2)
  })
  it('raw 跳过 JSON 解析', async () => {
    expect(await read(jsonFile, { raw: true })).toEqual(Buffer.from(JSON.stringify({ foo: 'bar' })))
  })
})
