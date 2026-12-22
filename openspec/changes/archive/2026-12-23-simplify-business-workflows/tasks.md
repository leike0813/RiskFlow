## 1 业务流程

各组独占文件可并行，交叉文件由主实施者串行合并。场景号沿用审查。
```mermaid
flowchart LR
  A[1.1] --> B[1.2]
  B --> C[2.1]
  D[1.3 至 1.8] --> C
```

- [ ] 1.1 IP-01 核查前辨认适用依据并按原任务续办（01 02），pnpm exec vitest run apps/web/test/identification-scope.test.tsx
- [x] 1.2 IP-02 在风险与措施范围内办理评估与处置（03 04 05 09 10 13 19），pnpm exec vitest run apps/web/test/assessment-scope.test.tsx
- [x] 1.3 IP-03 资料与工序按动作准备并保留逐份差异（07 08 20 21 25），pnpm exec vitest run apps/web/test/document-workspace.test.tsx
- [x] 1.4 IP-04 按授权办理成员和决定并恢复工作（14 15 22 23），pnpm exec vitest run apps/web/test/ssr-shells.test.tsx
- [x] 1.5 IP-05 助手按真实事项定位与比较（06 17），pnpm exec vitest run apps/web/test/assistant-dialog.test.tsx
- [x] 1.6 IP-06 按明确对象打开知识和工程记录（16 18 26），pnpm exec vitest run apps/web/test/governance-groups.test.ts
- [x] 1.7 IP-07 看板和结果页面区分业务范围与空态（24），pnpm exec vitest run apps/web/test/quality.test.tsx
- [x] 1.8 IP-08 按业务对象导出和追溯（11 12），pnpm exec vitest run apps/web/test/report-preview.test.ts

## 2 交付

- [ ] 2.1 IP-01 至 IP-08 执行 pnpm typecheck、pnpm test:browser、核对实机及中断恢复证据，按真实结论填写 delivery.md。
