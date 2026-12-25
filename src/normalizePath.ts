import literalPath from './internal/literalPath.js'

/**
 * Normalize file paths to absolute paths with special handling
 * @param input - Path string (supports ~, ./, ../, and ! prefix)
 * @returns Normalized absolute path or empty string if invalid
 * @example
 * normalizePath('./src')     // '/project/src'
 * normalizePath('~/docs')    // '/home/user/docs'
 */
const normalizePath = (input: string) =>
  typeof input === 'string' && input.startsWith('!')
    ? '!' + literalPath(input.slice(1))
    : literalPath(input)

export default normalizePath
