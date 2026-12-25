import { existsSync } from 'node:fs'
import { mkdir as ensureDir, writeFile, readFile, rm } from 'node:fs/promises'
import { stripVTControlCharacters } from 'node:util'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import backup from '../src/backup.js'
import clean from '../src/clean.js'
import copy from '../src/copy.js'
import download from '../src/download.js'
import echo from '../src/echo.js'
import exec from '../src/exec.js'
import isSame from '../src/isSame.js'
import mkdir from '../src/mkdir.js'
import move from '../src/move.js'
import normalizePath from '../src/normalizePath.js'
import read from '../src/read.js'
import recover from '../src/recover.js'
import remove from '../src/remove.js'
import rename from '../src/rename.js'
import sleep from '../src/sleep.js'
import stat from '../src/stat.js'
import write from '../src/write.js'
import zip from '../src/zip.js'

const TEMP_DIR = './temp/echo-option'
const tempFile = (name: string) => `${TEMP_DIR}/${name}`

const spyConsole = () => vi.spyOn(console, 'log').mockImplementation(() => undefined)

describe('echo option', () => {
  beforeEach(async () => {
    await rm(TEMP_DIR, { recursive: true, force: true })
    await ensureDir(TEMP_DIR, { recursive: true })
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    await rm(TEMP_DIR, { recursive: true, force: true })
  })

  it('高亮多个路径时保留递归通配符，不泄漏格式标记', async () => {
    const spy = spyConsole()
    const source = [tempFile('**/*.ts'), tempFile('**/*.js')]
    await copy(source)
    const output = stripVTControlCharacters(String(spy.mock.calls.at(-1)?.[0]))
    expect(output.endsWith('no files found matching ' + source.join(', '))).toBe(true)
  })

  it('已展开的绝对路径在日志中按工作目录缩写', async () => {
    const spy = spyConsole()
    const file = tempFile('example.txt')
    await write(normalizePath(file), 'test')
    const output = stripVTControlCharacters(String(spy.mock.calls.at(-1)?.[0]))
    expect(output.endsWith('wrote ' + file)).toBe(true)
  })

  it('冻结期间压缩进度和命令输出均静默，返回值仍完整', async () => {
    const spy = spyConsole()
    await writeFile(tempFile('source.txt'), 'source')
    const result = await echo.freeze(async () => {
      await zip(tempFile('source.txt'), TEMP_DIR, 'bundle.zip')
      return exec('echo captured')
    })
    expect(result[1]).toBe('captured')
    expect(spy).not.toHaveBeenCalled()
  })

  it('keeps echo enabled by default', async () => {
    const spy = spyConsole()
    await copy(`${TEMP_DIR}/missing-*.txt`)
    expect(spy).toHaveBeenCalled()
  })

  it('supports echo false in backup', async () => {
    const file = tempFile('backup.txt')
    await writeFile(file, 'backup')

    const spy = spyConsole()
    await backup(file, { echo: false })

    expect(existsSync(`${file}.bak`)).toBe(true)
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in clean', async () => {
    const dir = tempFile('clean')
    const file = `${dir}/a.txt`
    await ensureDir(dir)
    await writeFile(file, 'a')

    const spy = spyConsole()
    await clean(file, { echo: false })

    expect(existsSync(file)).toBe(false)
    expect(existsSync(dir)).toBe(false)
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in copy', async () => {
    const spy = spyConsole()
    await copy(`${TEMP_DIR}/missing-*.txt`, undefined, { echo: false })
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in download', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(Buffer.from('download'), { status: 200 })),
    )

    const spy = spyConsole()
    await download('http://test.com/a.txt', TEMP_DIR, 'a.txt', { echo: false })

    expect(existsSync(tempFile('a.txt'))).toBe(true)
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in exec', async () => {
    const spy = spyConsole()
    await exec('cd .', { echo: false })
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in isSame', async () => {
    const a = tempFile('a.txt')
    const b = tempFile('b.txt')
    await writeFile(a, 'same')
    await writeFile(b, 'same')

    const spy = spyConsole()
    const result = await isSame(a, `${TEMP_DIR}/missing.txt`, { echo: false })

    expect(result).toBe(false)
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in mkdir', async () => {
    const dir = tempFile('dir-a')
    const spy = spyConsole()
    await mkdir(dir, { echo: false })
    expect(existsSync(dir)).toBe(true)
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in move', async () => {
    const source = tempFile('move-a.txt')
    const targetDir = tempFile('move-target')
    const target = `${targetDir}/move-a.txt`
    await writeFile(source, 'move')
    await ensureDir(targetDir, { recursive: true })

    const spy = spyConsole()
    await move(source, targetDir, { echo: false })

    expect(existsSync(source)).toBe(false)
    expect(await readFile(target, 'utf8')).toBe('move')
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in read', async () => {
    const spy = spyConsole()
    const result = await read(tempFile('missing.txt'), { echo: false })
    expect(result).toBeUndefined()
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in recover', async () => {
    const source = tempFile('recover.txt')
    const bak = `${source}.bak`
    await writeFile(bak, 'recover')

    const spy = spyConsole()
    await recover(source, { echo: false })

    expect(await readFile(source, 'utf8')).toBe('recover')
    expect(existsSync(bak)).toBe(false)
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in remove', async () => {
    const spy = spyConsole()
    await remove(tempFile('missing.txt'), { echo: false })
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in rename', async () => {
    const source = tempFile('rename-old.txt')
    const targetName = 'rename-new.txt'
    const target = tempFile(targetName)
    await writeFile(source, 'rename')

    const spy = spyConsole()
    await rename(source, targetName, { echo: false })

    expect(existsSync(source)).toBe(false)
    expect(await readFile(target, 'utf8')).toBe('rename')
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in sleep', async () => {
    const spy = spyConsole()
    await sleep(1, { echo: false })
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in stat', async () => {
    const spy = spyConsole()
    const result = await stat(tempFile('missing.txt'), { echo: false })
    expect(result).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in write', async () => {
    const file = tempFile('write.txt')
    const spy = spyConsole()
    await write(file, 'write', { echo: false })
    expect(await readFile(file, 'utf8')).toBe('write')
    expect(spy).not.toHaveBeenCalled()
  })

  it('supports echo false in zip', async () => {
    const targetDir = tempFile('zip-target')
    await ensureDir(targetDir, { recursive: true })

    const spy = spyConsole()
    await writeFile(tempFile('source.txt'), 'file')
    await zip(tempFile('source.txt'), targetDir, { filename: 'a.zip', echo: false })
    await zip(tempFile('*.missing'), targetDir, { filename: 'b.zip', echo: false })

    expect(existsSync(`${targetDir}/a.zip`)).toBe(true)
    expect(spy).not.toHaveBeenCalled()
  })

  it('rejects the removed trailing echo argument', async () => {
    await expect(copy('a.txt', undefined, undefined, { echo: false })).rejects.toThrow(TypeError)
    await expect(write('a.txt', 'x', {}, { echo: false })).rejects.toThrow(TypeError)
    await expect(zip('a.txt', 'dist', 'a.zip', { echo: false })).rejects.toThrow(TypeError)
  })
})
