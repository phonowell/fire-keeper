import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import exec from '../src/exec.js'

const TEMP_DIR = './temp/exec'

describe('exec', () => {
  it('空白项及独立注释不影响其余命令', async () => {
    expect(
      await exec(['  ', 'echo first', '# note', '', 'echo last', ' '], { silent: true }),
    ).toEqual([0, 'last', ['first', 'last']])
    expect(await exec(['', '  '], { silent: true })).toEqual([0, '', []])
  })

  it.skipIf(process.platform === 'win32')('保留 shell 的 set -e 和子命令失败码', async () => {
    expect(
      await exec(['set -e', 'echo before; (exit 37); echo leaked', 'echo after'], { silent: true }),
    ).toEqual([37, 'before', ['before']])
  })

  it.skipIf(process.platform === 'win32')('不强制开启 set -e，复合命令按最终状态继续', async () => {
    expect(await exec(['false; echo ok', 'echo after'], { silent: true })).toEqual([
      0,
      'after',
      ['ok', 'after'],
    ])
  })

  it('应正常执行单条命令并返回结果', async () => {
    const result = await exec('echo hello')
    expect(result[0]).toBe(0)
    expect(result[1]).toContain('hello')
    expect(result[2].join('')).toContain('hello')
  })

  it('应支持数组命令并正确拼接', async () => {
    const result = await exec(['echo foo', 'echo bar'])
    expect(result[0]).toBe(0)
    expect(result[2].some((msg) => msg.includes('foo'))).toBeTruthy()
    expect(result[2].some((msg) => msg.includes('bar'))).toBeTruthy()
  })

  it('应处理 options 参数为 undefined', async () => {
    const result = await exec('echo opt', undefined)
    expect(result[0]).toBe(0)
    expect(result[1]).toContain('opt')
  })

  it('应支持并发执行', async () => {
    const [r1, r2] = await Promise.all([exec('echo concurrent1'), exec('echo concurrent2')])
    expect(r1[1]).toContain('concurrent1')
    expect(r2[1]).toContain('concurrent2')
  })

  it('输出以完整行返回，保留最后一行和多字节字符', async () => {
    const cmd = `node -e "const b=Buffer.from([228,184,173]);console.log('first');process.stdout.write(b.subarray(0,1));setTimeout(()=>process.stdout.write(b.subarray(1)),50)"`
    expect(await exec(cmd, { silent: true })).toEqual([0, '中', ['first', '中']])
  })

  it('大量输出按行收集，保留尾部没有换行符的内容', async () => {
    const cmd = `node -e "for(let i=0;i<200;i++)console.log(i);process.stdout.write('last')"`
    const [code, last, all] = await exec(cmd, { silent: true })
    expect(code).toBe(0)
    expect(last).toBe('last')
    expect(all).toEqual([...Array.from({ length: 200 }, (_, i) => String(i)), 'last'])
  })

  it('错误输出也保留完整行与退出码', async () => {
    const result = await exec(
      `node -e "console.error('first');console.error('last');process.exitCode=7"`,
      { silent: true },
    )
    expect(result).toEqual([7, 'last', ['first', 'last']])
  })

  it('前项失败后不执行后续复合命令中的任何部分', async () => {
    const result = await exec([`node -e "process.exit(3)"`, 'echo skipped; echo also-skipped'], {
      silent: true,
    })
    expect(result).toEqual([3, '', []])
  })

  it('读标准输入的非交互命令会收到 EOF', async () => {
    const cmd = `node -e "const t=setTimeout(()=>process.exit(8),1000);process.stdin.on('end',()=>{clearTimeout(t);console.log('eof')});process.stdin.resume()"`
    expect(await exec(cmd, { silent: true })).toEqual([0, 'eof', ['eof']])
  })

  it('数组命令遇到失败时应停止后续命令并返回失败码', async () => {
    const result = await exec(
      [
        `node -e "console.log('before')"`,
        `node -e "process.exit(3)"`,
        `node -e "console.log('after')"`,
      ],
      { echo: false, silent: true },
    )

    expect(result[0]).toBe(3)
    expect(result[2].some((msg) => msg.includes('before'))).toBe(true)
    expect(result[2].some((msg) => msg.includes('after'))).toBe(false)
  })

  it('数组命令应保留同一 shell 上下文', async () => {
    fs.mkdirSync(TEMP_DIR, { recursive: true })

    try {
      const result = await exec(['cd ./temp/exec', `node -e "console.log(process.cwd())"`], {
        echo: false,
        silent: true,
      })

      expect(result[0]).toBe(0)
      expect(result[1].replace(/\\/g, '/')).toMatch(/\/temp\/exec$/)
    } finally {
      fs.rmSync(TEMP_DIR, { force: true, recursive: true })
    }
  })
})
