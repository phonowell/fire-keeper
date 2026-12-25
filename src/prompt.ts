import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import prompts from 'prompts'

import echo from './echo.js'
import read from './read.js'
import write from './write.js'

type Choice<T> = { title: string; description?: string; value: T; disabled?: boolean }

type Option<T> = { id?: string; message?: string } & (
  | { type: 'text'; default?: string }
  | { type: 'number'; default?: number; min: number; max: number }
  | { type: 'confirm'; default?: boolean }
  | { type: 'toggle'; default?: boolean; on?: string; off?: string }
  | { type: 'auto' | 'multi' | 'select'; default?: number | string; list: (T | Choice<T>)[] }
)

type Type = Option<unknown>['type']
type Result<T> = {
  auto: T
  confirm: boolean
  multi: T[]
  number: number
  select: T
  text: string
  toggle: boolean
}

type Cache = Record<string, { type: Exclude<Type, 'multi'>; value: unknown }>
let queue: Promise<void> = Promise.resolve()
const messages = {
  auto: 'input',
  confirm: 'confirm',
  multi: 'select',
  number: 'input number',
  select: 'select',
  text: 'input text',
  toggle: 'toggle',
}

const toChoice = <T>(item: T | Choice<T>): Choice<T> =>
  typeof item === 'object' && item !== null && 'title' in item && 'value' in item
    ? (item as Choice<T>)
    : { title: String(item), value: item }

type Question = prompts.PromptObject<'value'> & { cursor?: number; fallback?: string }

const question = <T>(option: Option<T>, cached: unknown): Question => {
  const { type } = option
  const base = { name: 'value', message: option.message ?? messages[type] } as const
  const value = option.default ?? cached
  switch (type) {
    case 'text':
      return { ...base, type, initial: typeof value === 'string' ? value : '' }
    case 'number': {
      const { min, max } = option
      if (!Number.isFinite(min) || !Number.isFinite(max) || min > max)
        throw new RangeError('prompt: invalid number range')
      const initial =
        typeof value === 'number' && Number.isFinite(value)
          ? Math.min(max, Math.max(min, value))
          : min
      return { ...base, type, min, max, initial }
    }
    case 'confirm':
      return { ...base, type, initial: value === true }
    case 'toggle':
      return {
        ...base,
        type,
        active: option.on ?? 'on',
        inactive: option.off ?? 'off',
        initial: value === true,
      }
    case 'auto':
    case 'select':
    case 'multi': {
      const all = option.list.map(toChoice)
      const choices = all.filter((choice) => !choice.disabled)
      if (!choices.length) throw new RangeError('prompt: no enabled choices')
      const preferred =
        typeof option.default === 'number'
          ? all.at(Math.max(-all.length, Math.min(option.default, all.length - 1)))
          : choices.find((choice) => isDeepStrictEqual(choice.value, value))
      const initial = preferred ? Math.max(0, choices.indexOf(preferred)) : 0
      if (type === 'multi') return { ...base, type: 'multiselect', choices, cursor: initial }
      if (type === 'select') return { ...base, type, choices, initial }

      // Autocomplete falls back to the title for falsy values and submits on Escape.
      const suggestions = choices.map((choice) => ({ ...choice, value: choice }))
      let matches = suggestions
      let exited = false
      return {
        ...base,
        type: 'autocomplete',
        initial,
        choices: suggestions,
        suggest: async (input: string) => {
          const prefix = input.toLowerCase()
          matches = suggestions.filter((item) => item.title.toLowerCase().startsWith(prefix))
          return matches
        },
        fallback: 'No matches',
        onState: (state: { exited?: boolean }) => {
          exited = !!state.exited
        },
        format: (choice: Choice<T> | undefined) => {
          if (exited) return undefined
          // A pasted newline may submit before the last suggestion promise settles.
          const selected = matches.find((item) => item.value === choice) ?? matches.at(0)
          return selected?.value.value
        },
      }
    }
    default:
      throw new Error(`invalid type '${String(type)}'`)
  }
}

/**
 * Prompt for input. Cancellation returns undefined. Multi-select returns an array and never caches choices.
 * Disabled choices are omitted. Numeric defaults locate choices by index before filtering.
 * An explicit default takes precedence over a previous answer with the same ID and type.
 * @example
 * const name = await prompt({ type: 'text', message: 'Your name:' })
 * const env = await prompt({ type: 'select', list: ['dev', 'prod'] })
 */
function prompt<T>(option: Option<T> & { type: 'multi' }): Promise<T[] | undefined>
function prompt<T>(option: Option<T> & { type: 'auto' | 'select' }): Promise<T | undefined>
function prompt<T, U extends Type = Type>(
  option: Option<T> & { type: U },
): Promise<Result<T>[U] | undefined>
function prompt<T>(option: Option<T>): Promise<unknown> {
  const { id, type } = option
  const cachePath = resolve('temp/cache-prompt.json')
  const answer = queue.then(() =>
    echo.whisper(async () => {
      const cache =
        id && type !== 'multi' ? await read<Cache>(cachePath, { literal: true }) : undefined
      const cached = id ? cache?.[id] : undefined
      const { value } = await prompts(
        question(option, cached?.type === type ? cached.value : undefined),
      )
      if (id && type !== 'multi' && value !== undefined) {
        await write(cachePath, { ...cache, [id]: { type, value } })
      }
      return value as unknown
    }),
  )
  queue = answer.then(
    () => undefined,
    () => undefined,
  )
  return answer
}

export default prompt
