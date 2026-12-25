import { AsyncLocalStorage } from 'node:async_hooks'

import ansis from 'ansis'

import home from './home.js'
import root from './root.js'

type State = { isFrozen: boolean; isSilent: boolean }
type Operation<T> = Promise<T> | (() => Promise<T>)

const context = new AsyncLocalStorage<State>()
const globalState: State = { isFrozen: false, isSilent: false }
const state = () => context.getStore() ?? globalState
const pending = { freeze: 0, whisper: 0 }

const separator = `${ansis.gray('›')} `

/**
 * Enhanced console logging with type-based formatting
 * @template T - Message type
 * @param args - Single message or [type, message] tuple
 * @returns The original message value
 * @example
 * echo('info', 'Starting process...')
 * echo('Hello world') // Uses default type
 */
const log = <T>(...args: [T] | [string, T]): T => {
  const [type, message] = args.length === 1 ? ['default', args[0]] : args

  if (echo.isSilent) return message

  const msg = String(message).trim()
  if (!msg) return message

  console.log(render(type, msg))
  return message
}

const echo = Object.defineProperties(log, {
  isFrozen: {
    get: () => pending.freeze > 0 || state().isFrozen,
    set: (value: boolean) => {
      state().isFrozen = value
    },
  },
  isSilent: {
    get: () => pending.freeze + pending.whisper > 0 || state().isSilent,
    set: (value: boolean) => {
      if (!echo.isFrozen) state().isSilent = value
    },
  },
}) as typeof log & State

const silence = async <T>(mode: 'freeze' | 'whisper', operation: Operation<T>): Promise<T> => {
  if (typeof operation === 'function') {
    return context.run({ isSilent: true, isFrozen: mode === 'freeze' || echo.isFrozen }, operation)
  }

  pending[mode]++
  try {
    return await operation
  } finally {
    pending[mode]--
  }
}

/** Silence this async callback even if it calls resume. An already started promise mutes globally until settled. */
const freeze = <T>(operation: Operation<T>) => silence('freeze', operation)

/** Silence only this callback and its async descendants. Pass a callback for isolation from concurrent work. */
const whisper = <T>(operation: Operation<T>) => silence('whisper', operation)

const makeTime = (): string => {
  const date = new Date()
  return [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((it) => it.toString().padStart(2, '0'))
    .join(':')
}

/**
 * Pause echo output until resumed
 * @example
 * ```typescript
 * echo('This will show')
 * echo.pause()
 * echo('This will be silent')
 * echo.resume()
 * echo('This will show again')
 * ```
 */
const pause = (): void => {
  echo.isSilent = true
}

const render = (type: string, message: string): string =>
  [renderTime(), separator, renderType(type), renderContent(message)].join('')

const renderContent = (input: string): string =>
  renderPath(input).replace(/(?<![/\\])\*\*(.*?)\*\*(?![/\\*])/g, (_, text: string) =>
    ansis.magenta(renderPath(text)),
  )

const renderPath = (input: string): string => {
  const cwd = root()
  const userHome = home()
  if (input === cwd) return '.'
  if (input === userHome) return '~'
  const prefix = cwd.endsWith('/') ? cwd : cwd + '/'
  if (input.startsWith(prefix)) return './' + input.slice(prefix.length)
  if (input.startsWith(userHome + '/')) return '~' + input.slice(userHome.length)
  return input
}

const renderTime = () => `${ansis.gray(`[${makeTime()}]`)} `

const renderType = (type: string) => {
  const key = type.trim().toLowerCase()
  return key === 'default'
    ? ''
    : ansis.cyan.underline(key) + ' '.repeat(Math.max(10 - key.length, 0))
}

/**
 * Resume echo output after being paused
 * @example
 * ```typescript
 * echo.pause()
 * // ... some operations ...
 * echo.resume() // Echo is now active again
 * ```
 */
const resume = (): void => {
  echo.isSilent = false
}

export { renderPath }
export default Object.assign(echo, { freeze, pause, resume, whisper })
