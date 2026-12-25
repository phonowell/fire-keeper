type Leaf<T> = T extends readonly (infer U)[] ? Leaf<U> : T

/**
 * Flatten nested arrays recursively into a single level
 * @template T - Element type
 * @param array - Nested array structure to flatten
 * @throws TypeError when an array contains itself directly or indirectly
 * @returns Single-level array with preserved order
 * @example
 * flatten([1, [2, [3]], 4]) // [1, 2, 3, 4]
 */
function flatten<T>(array: readonly T[]): Leaf<T>[]
function flatten<T>(array: readonly (T | readonly T[])[]): Leaf<T>[]
function flatten(array: readonly unknown[]): unknown[] {
  const result: unknown[] = []
  const stack = [{ items: array, index: 0 }]
  const active = new Set([array])
  while (stack.length) {
    const frame = stack.at(-1)
    if (!frame) break
    if (frame.index >= frame.items.length) {
      active.delete(frame.items)
      stack.pop()
      continue
    }
    const index = frame.index++
    if (!Object.hasOwn(frame.items, index)) continue
    const item = frame.items[index]
    if (Array.isArray(item)) {
      if (active.has(item)) throw new TypeError('flatten: cyclic array')
      active.add(item)
      stack.push({ items: item, index: 0 })
    } else result.push(item)
  }
  return result
}

export default flatten
