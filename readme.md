# Fire Keeper

Node.js 自动化工具箱，支持文件批处理、归档、监听和命令执行。需要 Node.js ≥24，使用 ESM，提供 TypeScript 声明。

```shell
pnpm add fire-keeper
```

## 备份并打包

```typescript
import backup from 'fire-keeper/backup'
import { zip } from 'fire-keeper'

await backup('./config.json')
await zip('./src/**/*.ts', './build', 'sources.zip')
```

## 批量读取并监听

```typescript
import { glob, read, runConcurrent, watch } from 'fire-keeper'

const files = await glob('./src/**/*.ts')
await runConcurrent(
  5,
  files.map((f) => () => read(f, { literal: true })),
)

const unwatch = watch(files, (path) => console.log('changed:', path), { debounce: 300 })
process.once('SIGINT', () => void unwatch())
```

[模块清单与行为规格](https://github.com/phonowell/fire-keeper/blob/main/spec.md) 链接到各模块的验收用例。参数与示例见源码 JSDoc 和 npm 包内的 `dist/api.md`。

## 开发

使用项目指定的 pnpm 版本，执行 `pnpm install --frozen-lockfile` 安装依赖。修改行为先改规格，再补失败用例。修复已有契约可直接从回归测试开始。

| 命令                 | 用途                                                                            |
| -------------------- | ------------------------------------------------------------------------------- |
| `pnpm test`          | 运行测试并核对规格、源码和测试文件                                              |
| `pnpm build`         | 测试通过后生成入口、打包、校验导出和声明、生成 API 文档                         |
| `pnpm check`         | 本地全量检查，包含 lint、构建和类型检查                                         |
| `pnpm check:package` | 构建后用独立目录安装并验证发布包，需要 sh 和包源访问，Linux CI 和发布前自动运行 |
| `pnpm fmt`           | 格式化文件                                                                      |

原 `pnpm task build` 改用 `pnpm build`。换行交给格式化工具处理，依赖按需使用 `pnpm update <包名>`。已移除交互任务菜单和单独的 JSDoc 折叠任务。

[MIT License](./license.md)
