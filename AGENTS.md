# Fire Keeper

先读 [行为规格](./spec.md) 中受影响的条目和链接的测试。行为变更先改规格，修复已有契约直接补回归测试。评审关注调用方、失败后的状态和跨平台差异。

- Node.js ≥24，ESM。公开模块放在 `src/<name>.ts` 并默认导出函数，内部实现放在 `src/internal/`。相对导入使用 `.js`。
- 参数、示例写在源码 JSDoc。用 `pnpm build` 生成 `src/index.ts`、包导出和 `dist/`，不要手改生成物。
- 测试使用 `temp/<模块>/` 下的隔离数据并清理。先跑受影响用例，交付前运行 `pnpm check`。
- 发布由 [release.yml](./.github/workflows/release.yml) 处理。仅在获得发布授权时推送与包版本一致的 `v<version>` 标签。
