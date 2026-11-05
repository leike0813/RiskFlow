# 验证结论

结论：PASS，仅限基础 API 独立装配已配置 MinerU，不代表资料界面、清洗或离线部署通过。

- 基线47d4eef上的start.mjs三处装配补丁已核对；只按配置装配，不加载基础实例不需要的模型与checkpointer秘密。无配置仍拒绝，秘密权限检查仍生效。
- 2026-11-05再次运行部署入口和MinerU protocol、normalization、official-normalization测试：4文件154项通过；Node语法及相关ESLint通过。日志 `/tmp/riskflow-mineru-baseline-final.log`。
- BM-S01：本轮可见Chrome原D02扫描PDF与D03 DOCX均经唯一确认执行，分别生成18段/1页、13段/1表/32单元格；用户分别明确核验完毕。原件、版本、工件和审计引用见 `references/acceptance/cw-v2-ui-round2-20261104/验收记录.md` 及实例evidence。
- BM-S02：参数化秘密加载回归覆盖缺配置、已配置与0600边界；真实基础HTTP装配用受控503验证调用解析器，未冒充官网结果。
- IP-01与IP-02四项任务均完成。用户已批准后续统一重构，并明确执行包含基线提交的计划。
- 保留限制：正文查看、分段组织、导航、会话提示和批量流程缺口进入下一change；网络官网解析不代表C38离线交付。未清库、覆盖来源或提交凭据。
