/**
 * Execute a snapshot of async tasks with bounded parallelism.
 * @param concurrency - Maximum parallel tasks
 * @param tasks - Functions validated before execution. Results and aggregate errors follow input order.
 * @param options - stopOnError rejects on first failure and skips queued tasks. Running tasks continue.
 */
const runConcurrent = async <T>(
  concurrency: number,
  tasks: readonly (() => Promise<T>)[],
  { stopOnError = false }: { stopOnError?: boolean } = {},
): Promise<T[]> => {
  if (!Number.isInteger(concurrency) || concurrency < 1)
    throw new TypeError('runConcurrent: concurrency must be a positive integer')

  const queue = [...tasks]
  if (queue.some((task) => typeof task !== 'function'))
    throw new TypeError('runConcurrent: every task must be a function')
  const pending = queue.entries()
  const results: T[] = []
  const errors: { index: number; error: unknown }[] = []

  const worker = async () => {
    while (!stopOnError || !errors.length) {
      const next = pending.next()
      if (next.done) return
      const [index, task] = next.value
      try {
        results[index] = await task()
      } catch (error) {
        errors.push({ index, error })
        if (stopOnError) throw error
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker))
  if (errors.length)
    throw new AggregateError(
      errors.sort((a, b) => a.index - b.index).map((item) => item.error),
      'Some tasks failed to execute',
    )
  return results
}

export default runConcurrent
