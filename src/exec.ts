import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

import ansis from 'ansis'

import echo from './echo.js'

type Options = {
  echo?: boolean
  silent?: boolean
}

export type Result = [number, string, string[]]

const getCommandString = (cmd: string | string[]) => {
  const commands = (Array.isArray(cmd) ? cmd : [cmd]).filter((command) => command.trim())
  if (process.platform === 'win32') {
    return commands
      .map(
        (command) =>
          `${command}\nif (-not $?) { if ($LASTEXITCODE) { exit $LASTEXITCODE }; exit 1 }`,
      )
      .join('\n')
  }
  // An && list disables errexit inside its non-final groups.
  return commands.join('\ncase $? in 0) ;; *) exit "$?" ;; esac\n')
}

/**
 * Run non-interactive shell commands and collect non-empty UTF-8 lines
 * @param {string | string[]} cmd - Commands share one shell. Blank entries are ignored.
 * @param {Object} [options] - Configuration options
 * @param {boolean} [options.silent] - Suppress command output logging
 * @param {boolean} [options.echo] - Suppress the command echo line
 * @returns {Promise<[number, string, string[]]>} [exitCode, lastLine, lines]
 *
 * @example
 * // Multiple commands execute in order and stop on first failure
 * await exec(['mkdir dist', 'tsc', 'node dist/index.js'])
 *
 * // Silent background task
 * await exec('npm install', { silent: true })
 */
const exec = (
  cmd: string | string[],
  { echo: shouldEcho = true, silent = false }: Options = {},
): Promise<Result> => {
  const command = getCommandString(cmd)
  if (!command) return Promise.resolve([0, '', []])

  if (!silent && shouldEcho) echo('exec', Array.isArray(cmd) ? cmd.join(' && ') : cmd)

  return executeCommand(command, silent)
}

const executeCommand = (command: string, silent: boolean): Promise<Result> => {
  const windows = process.platform === 'win32'
  const shell = windows ? 'powershell.exe' : '/bin/sh'
  const args = windows
    ? [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ${command}`,
      ]
    : ['-c', command]

  return new Promise<Result>((resolve) => {
    const lines: string[] = []
    const record = (line: string, isError: boolean) => {
      if (!line.trim()) return
      lines.push(line)
      if (!silent && !echo.isSilent) console.log(isError ? ansis.red(line) : ansis.gray(line))
    }
    let failed = false
    const fail = (error: Error) => {
      failed = true
      record(error.message, true)
    }
    const proc = spawn(shell, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    for (const input of [proc.stdout, proc.stderr]) {
      const reader = createInterface({ input, crlfDelay: Infinity })
      reader.on('error', fail)
      reader.on('line', (line) => record(line, input === proc.stderr))
    }
    proc.on('error', fail)
    proc.on('close', (code) =>
      resolve([
        code === null || code < 0 || (failed && code === 0) ? 1 : code,
        lines.at(-1) ?? '',
        lines,
      ]),
    )
  })
}

export default exec
