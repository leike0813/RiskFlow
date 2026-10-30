# Flash 默认模型与真实验收交接

2026-10-30：12/12 tasks 完成，最终核验 PASS_WITH_QUALITY_LIMITATIONS。详见 [verification.md](verification.md) 与[机器证据](evidence/scoring-and-parent-recovery-20261030-r10-r11.json)。不提交 Git；原未提交工作和历史失败保留。

## 当前结果

- 默认业务 LLM：MiniMax-M3.1-Flash。Embedding：http://127.0.0.1:11434，qwen3-embedding:4b，2560 维，Ollama 0.34.1；MinerU 独立。
- r10 五工序识别完成，17 组可见复核通过 1、拒绝 16，形成 1 条正式风险。原评分任务因输入 quota 失败，父图经修复后正确聚合到失败终态，旧任务没有重跑。
- r11 对同一风险先取得真实评分负例：现场证据不足仍给分，且缺施工日志字段，无正式评估。随后显式引用此前已登记的同工程同空间合成岩体日志，形成新准备与新运行。
- 补资料评分真实调用 Flash 一次，输入 6756、输出 277 token；按现场合成描述得到 stable/2 分。原准则 requireReview=false，自动接受，无人工评分裁决。
- 确定性 P=3.2、C=2，矩阵 level-3；正式评估一条、预警四条，新 assess 父运行 completed。重复启动仍一条评估、一次模型调用。未把此成功冒称原 identify-and-assess 父运行成功。
- 正式记录：risk-assessment-record-b5f0468b02f4255d7e7a90eaf72cfffe7d16965d98d14f9fd3dcacf355f41193@1。保留风险、补充来源、输入快照、模型候选、接受集、规则/权重/矩阵及审计引用。

## 修复与工程证据

父图事务分类、失败态事件恢复、评估入口身份及父事件作用域；C24/C30 物理清单身份；精确 I9→I8 等待回环；C03 重放的首次工件引用；完成识别的历史复核不再制造等待，推进身份绑定实际等待集合。评分摘要仅去重重复证据，逐字段可无损还原，不扩预算或删事实。

六文件 200 项、最新评分引擎 50 项与父图 59 项通过；最后等待身份变更的相关 8 项通过。最终生产构建、相关 lint/格式、git diff --check 和 change strict 通过。九个 delta 与主规格逐项一致；全量主规格上轮 42 通过、五个既存长正文失败，本轮未重跑全仓。批次重叠，不累加测试数量。

## 运行与限制

当前外部配置和证据：/home/joshua/.local/state/riskflow/acceptance/llm-flash-20261030-r11-scoring-evidence-dedup/，正式进程见 activation-v3.json。r10 原失败父运行和识别成果在相邻 llm-flash-20261030-r10-artifact-replay/。可见 Chrome CDP 127.0.0.1:19333，业务 https://localhost:19444；不关闭浏览器，不启动开发服务器。

合成小样本不证明真实工程准确率。缺现场依据时模型仍可能过度推断；正式工程须甲方复核样本、准则及是否强制人工审阅该类评分。此项质量限制未用提示词、硬编码分值或补充其它空间资料掩盖。本次没有新处置建议、执行反馈、GPU 或禁网验收。
