import echo from './echo.js'

type Options = {
  echo?: boolean
}

/**
 * Sleep for specified milliseconds with optional logging
 * @param delay - Delay in milliseconds (default: 0, negatives treated as 0)
 * @throws RangeError for positive delays above Number.MAX_SAFE_INTEGER
 * @param options - { echo? }
 * @example
 * await sleep(1000)  // Sleep for 1 second
 * await sleep()      // Minimal delay
 */
const sleep = async (
  delay: number = 0,
  { echo: shouldEcho = true }: Options = {},
): Promise<void> => {
  const ms = typeof delay === 'number' && !isNaN(delay) ? Math.max(0, delay) : 0

  if (ms > Number.MAX_SAFE_INTEGER)
    throw new RangeError('sleep: delay exceeds the safe integer range')
  const limit = 2 ** 31 - 1
  let left = ms
  while (left > limit) {
    left -= limit
    await new Promise<void>((resolve) => setTimeout(resolve, limit))
  }
  await new Promise<void>((resolve) => setTimeout(resolve, left))

  if (ms > 0 && shouldEcho) echo('sleep', `slept **${ms} ms**`)
}

export default sleep
