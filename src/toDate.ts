/**
 * Convert input to Date object. Handles various formats and validates results.
 * @param input - Date object, timestamp (number), or date string
 * @returns A valid Date object after 1970-01-01
 * @throws Error when input is invalid or results in date before epoch
 * @example
 * ```
 * toDate(new Date())        // Current date
 * toDate(1640995200000)     // 2022-01-01
 * toDate('2021-01-01')      // Hyphenated format
 * toDate('2021/01/01')      // Slash format
 * toDate('2021-01-01T12:00:00Z') // ISO format
 * ```
 */
const toDate = (input: Date | number | string) => {
  if (typeof input === 'string') {
    const parts = /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})(?=[Tt\sZz]|$)/u.exec(input.trim())
    if (parts) {
      const [, year, , month, day] = parts
      const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()
      if (Number(day) > last) throw new Error('invalid input')
    }
  } else if (!(input instanceof Date) && typeof input !== 'number') throw new Error('invalid input')
  const result = new Date(input)
  if (!(result.getTime() > 0)) throw new Error('invalid input')
  return result
}

export default toDate
