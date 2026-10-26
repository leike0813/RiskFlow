# Tasks

## 1. 合成矩阵与材料

- [x] 1.1 IP-01：更新 5×5 版本 2 矩阵与生成器，同步三类矩阵引用；用生产 Schema 与 72 例原分级比对验证。
- [x] 1.2 IP-02：同步 25 格候选及边界、自检、材料说明；以生成器内存构造比对与 pnpm acceptance:synthetic check --pack references/acceptance/synthetic-v1 验证。

## 2. 范围核验

- [x] 2.1 IP-03：运行 pnpm exec vitest run scripts/acceptance/synthetic.test.mjs、openspec validate prepare-synthetic-five-by-five-matrix --strict --no-interactive，记录结果与 UI 前置状态。
