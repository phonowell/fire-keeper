/**
 * Remove specified characters from the end of a string
 * @param source - String to trim
 * @param chars - Characters to remove (defaults to whitespace)
 * @returns Trimmed string
 * @example
 * trimEnd('  hello  ')        // '  hello'
 * trimEnd('hello...', '.')    // 'hello'
 */
const trimEnd = (source: string, chars?: string) => {
  if (chars === undefined) return source.trimEnd()
  if (!chars) return source

  const remove = new Set(chars)
  let end = source.length
  while (end > 0) {
    let start = end - 1
    if (start > 0 && (source.codePointAt(start - 1) ?? 0) > 0xffff) start--
    if (!remove.has(source.slice(start, end))) break
    end = start
  }
  return source.slice(0, end)
}

export default trimEnd
