type KeyValue<T, K extends string> = T extends object
  ? K extends keyof T
    ? T[K]
    : K extends `${infer N extends number}`
      ? N extends keyof T
        ? T[N]
        : undefined
      : undefined
  : undefined

type Segment<T, P extends string> = string extends P
  ? unknown
  : P extends `${infer L}[${infer I}]${infer R}`
    ? Segment<T, `${L}.${I}.${R}`>
    : P extends `${infer K}.${infer Rest}`
      ? Segment<K extends '' ? T : KeyValue<T, K>, Rest>
      : P extends ''
        ? T
        : KeyValue<T, P>

type PathValue<T, P extends string[]> = P extends [
  infer Head extends string,
  ...infer Rest extends string[],
]
  ? PathValue<Segment<T, Head>, Rest>
  : P extends []
    ? T
    : unknown

type AtFn = {
  <T extends readonly unknown[], N extends number>(
    input: T,
    index: N,
  ): (`${N}` extends `-${number}` ? T[number] : T[N]) | undefined
  <T extends Record<string, unknown>, P extends string[]>(
    input: T,
    ...paths: P
  ): PathValue<T, P> | undefined
}

/**
 * Read nested own properties in arrays or objects
 * @template T - Expected return type
 * @param {unknown[] | Record<string, unknown>} input - Target array or object
 * @param {...(string | number)} paths - Access path as numbers (array indices), strings (object keys), or dot notation
 * @returns {T | undefined} Value at path or undefined if not found
 * @example
 * // Array access (positive/negative indices)
 * at([1, 2, 3], 1)    // 2
 * at([1, 2, 3], -1)   // 3
 *
 * // Object access (key/path)
 * at({a: {b: 1}}, 'a.b')      // 1
 * at({a: {b: 1}}, 'a', 'b')   // 1
 */
const at: AtFn = (input: unknown, ...paths: (string | number)[]): unknown => {
  if (Array.isArray(input)) {
    const index = paths[0]
    if (typeof index !== 'number') return undefined
    const position = index < 0 ? input.length + index : index
    return Object.hasOwn(input, position) ? input[position] : undefined
  }

  let current = input
  for (const key of paths
    .join('.')
    .replace(/\[([^\]]*)\]/g, '.$1.')
    .split('.')) {
    if (!key) continue
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, key))
      return undefined
    current = (current as Record<string, unknown>)[key]
  }
  return current
}

export default at
