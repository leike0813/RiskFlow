# Implementation Plan

- IP-01：按 D-01/D-02 更新生成器的矩阵声明、risk_level、配置和引用，以及四份配置 JSON。验证矩阵 Schema、25 格及原 72 例分级不变。
- IP-02：按 D-03 同步矩阵边界用例和 25 格中心点，更新生成器自检与四份材料说明。验证生成器内存构造与提交 JSON 一致，运行 pnpm acceptance:synthetic check --pack references/acceptance/synthetic-v1。
- IP-03：运行 pnpm exec vitest run scripts/acceptance/synthetic.test.mjs 和 openspec validate prepare-synthetic-five-by-five-matrix --strict --no-interactive，记录真实结果；UI 发布和业务验收另行分步。
