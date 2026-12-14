# Fire Keeper

一个专注于自动化工作的 Node.js/TypeScript 工具箱。
A Node.js/TypeScript toolkit focused on automation tasks.

需要 Node.js ≥24，使用 ESM，提供 TypeScript 类型声明。

## 安装 | Installation

使用你喜欢的包管理器安装：

```shell
# pnpm
pnpm i fire-keeper

# npm
npm i fire-keeper

# yarn
yarn add fire-keeper
```

## 快速开始 | Quick Start

```typescript
// 导入单个功能
import backup from 'fire-keeper/backup'
await backup('./data.txt') // 创建 data.txt.bak

// 或导入所有功能
import * as fk from 'fire-keeper'
await fk.copy('./src', './dist') // 复制整个目录到 ./dist/src
await fk.remove('./temp') // 删除文件夹
```

## 功能索引 | Function Index

各模块的参数与示例见源码 JSDoc，npm 包内附自动生成的 `dist/api.md`。

- 文件操作：`backup`、`recover`、`clean`、`copy`、`move`、`rename`、`remove`、`mkdir`、`download`、`zip`
- 读写与查找：`glob`、`read`、`write`、`stat`、`isExist`、`isSame`、`watch`
- 路径：`getName`、`getBasename`、`getDirname`、`getExtname`、`getFilename`、`normalizePath`、`home`、`root`
- 命令行与执行：`argv`、`echo`、`prompt`、`wrapList`、`exec`、`run`、`runConcurrent`、`sleep`、`os`
- 数据处理：`at`、`findIndex`、`flatten`、`toArray`、`toDate`、`trimEnd`

## 常用示例 | Examples

```typescript
import { backup, copy, remove, zip } from 'fire-keeper'

await remove('./dist')
await copy('./src', './dist')
await zip('./dist/**/*', './build', 'output.zip')
await backup('./config.json', { concurrency: 3 })
```

```typescript
import { glob, read, runConcurrent, watch } from 'fire-keeper'

const files = await glob('./src/**/*.ts')
await runConcurrent(
  5,
  files.map((f) => () => read(f)),
)

const unwatch = watch(files, (path) => console.log('changed:', path), { debounce: 300 })
process.once('SIGINT', () => void unwatch())
```

## 开发指南 | Development

| 命令         | 用途                                |
| ------------ | ----------------------------------- |
| `pnpm test`  | 串行运行测试                        |
| `pnpm build` | 测试、生成入口、打包并生成 API 文档 |
| `pnpm lint`  | 自动修复并格式化                    |
| `pnpm task`  | 选择并运行任务                      |

开发约定见 [AGENTS.md](./AGENTS.md)。

## 许可证 | License

[MIT License](./license.md)

## 贡献 | Contributing

欢迎提交 Issue 和 Pull Request！

## 作者 | Author

- [Mimiko Phonowell](https://github.com/phonowell)

## 链接 | Links

- [GitHub 仓库](https://github.com/phonowell/fire-keeper)
- [NPM 包](https://www.npmjs.com/package/fire-keeper)
