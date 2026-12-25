import yargs from 'yargs'
import { hideBin } from 'yargs/helpers'

/**
 * Parse arguments without consuming --help or --version or exiting the host process
 * @returns Promise resolving to parsed arguments object
 * @example
 * const args = await argv()
 * console.log(args.name) // --name value
 * console.log(args._)    // positional args
 */
const argv = (): Promise<{
  [x: string]: unknown
  _: (string | number)[]
  $0: string
}> => yargs(hideBin(process.argv)).help(false).version(false).exitProcess(false).parseAsync()

export default argv
