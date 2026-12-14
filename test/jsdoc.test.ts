import { expect, it, vi } from 'vitest'

import * as fk from '../src/index.js'
import format from '../tasks/jsdoc.js'

vi.mock('../src/index.js', { spy: true })

it('只折叠单行说明，保留缩进、标签和多行说明', async () => {
  const paths = Object.assign(['a.ts', 'b.ts'], { __IS_LISTED_AS_SOURCE__: true as const })
  vi.mocked(fk.glob).mockResolvedValue(paths)
  const unchanged = '/**\n * @internal\n */\n/**\n * a\n * b\n */'
  vi.mocked(fk.read)
    .mockResolvedValueOnce('  /**\n   * text\n   */\n' + unchanged)
    .mockResolvedValueOnce(unchanged)
  vi.mocked(fk.write).mockResolvedValue(undefined)
  await format()
  expect(fk.write).toHaveBeenCalledExactlyOnceWith('a.ts', '  /** text */\n' + unchanged)
})
