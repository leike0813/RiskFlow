# 工程规则集：合成文档示例

仅用于领域讨论。工程、资料、条款、指标和阈值均为合成内容，不是甲方规则，不可导入验收工程或用于施工判断。以下 JSON 是结构草案，不满足现有导入契约；字段名和具体 Schema 留待 OpenSpec 设计。

当前可复用的能力是结构化评分、定性判断准则及统一区间求值。统一工程规则集目录、输入声明与条款覆盖清单属于拟议领域变更。

## 合成原文

假设工程已采用《合成规范》版本 1，并录入《合成工程说明》版本 1：

- 规范 §A：在合成工序 P 中，对合成指标 X 评分；X 为单次有效观测的非负幅值，单位 mm。`0 ≤ X < 10` 得 1 分，`X ≥ 10` 得 2 分。
- 规范 §B：核查对象的防护完整性。有当期证据证明所需部位完整，记“完整”、1 分；有当期证据证明至少一个所需部位缺失，记“缺失”、2 分。证据不足不能判为完整。
- 规范 §C：开工前核查现场标识及记录的一致性。本文未给出可以自动判定的完整方法。
- 工程说明 §1：明确本工程采用合成工序 P，并列明 §B 所需核查部位与 §C 对应标识。

§A 只评价单个已选定观测；它没有定义“工程最大值”“24 小时平均值”等聚合口径。不得由模型临时补出这些含义。

## 结构草案

下例只展示两条评分规则的核心内容。引用字符串均为示例精确版本标识；`draft` 表示尚未确认，运行推演是假定后续确认发布后的结果。

```json
{
  "exampleOnly": true,
  "ruleSet": { "id": "demo-rules", "version": "draft-1", "status": "draft" },
  "projectRevision": "demo-project@1",
  "scope": { "process": "demo-process-P@1", "uses": ["assessment-scoring"] },
  "configurationRefs": { "indicatorSystem": "demo-indicators@1" },
  "sources": [
    { "ref": "demo-standard@1", "role": "adopted-standard" },
    { "ref": "demo-project-note@1", "role": "project-facts" }
  ],
  "rules": [
    {
      "id": "demo-score-X",
      "version": "1",
      "type": "objective-scoring",
      "appliesTo": "demo-process-P@1",
      "indicatorRef": "demo-indicators@1/X",
      "input": {
        "meaning": "目标对象的一次有效观测幅值",
        "unit": "mm",
        "minimum": 0,
        "origin": "monitoring-observation",
        "selection": "运行需明确目标测点、观测身份与冻结快照；此规则不作聚合"
      },
      "scoringThresholds": [
        { "thresholdId": "x-low", "operator": "between", "value": 0, "upperValue": 10, "score": 1 },
        { "thresholdId": "x-high", "operator": "gte", "value": 10, "score": 2 }
      ],
      "sourceBindings": [
        { "source": "demo-standard@1", "segment": "demo-standard-v1-A-01", "clause": "A" },
        { "source": "demo-project-note@1", "segment": "demo-project-note-v1-1-01", "clause": "1" }
      ]
    },
    {
      "id": "demo-score-protection",
      "version": "1",
      "type": "judgment-scoring",
      "appliesTo": "demo-process-P@1",
      "indicatorRef": "demo-indicators@1/protection",
      "input": {
        "meaning": "工程说明所列部位在本次核查时点的防护完整性",
        "origin": "project-evidence",
        "selection": "运行固定目标对象、核查时点、部位清单版本和实际证据"
      },
      "judgmentRubric": {
        "instruction": "完整须有覆盖全部所需部位的当期证据；缺失须有至少一处缺失的当期证据。无法判明时不产生分数。",
        "allowNumericEstimation": false,
        "requireReview": false,
        "evidenceRequirements": ["证据可定位到目标对象、核查时点及所需部位"],
        "levels": [
          { "levelId": "complete", "description": "全部所需部位完整", "minScore": 1, "maxScore": 1 },
          { "levelId": "incomplete", "description": "至少一处所需部位缺失", "minScore": 2, "maxScore": 2 }
        ]
      },
      "sourceBindings": [
        { "source": "demo-standard@1", "segment": "demo-standard-v1-B-01", "clause": "B" },
        { "source": "demo-project-note@1", "segment": "demo-project-note-v1-1-01", "clause": "1" }
      ]
    }
  ]
}
```

示例省略现有评分成员所需的完整适用性三维、分级区间及治理封装，不应当作现有 DTO。正式设计需复用这些已有契约；这里只讨论新的共同目录如何组织它们。P/C、权重、风险矩阵不在这两条规则中重新定义；启动完整评估仍须引用所需配置的明确版本。

`requireReview: false` 仅是假设合成准则获批时选择了不强制逐次人工复核。它不允许跳过确定性校验或其他确实需要的复核；这里的“1 分、2 分”是单指标原始评分，不是 P/C 或风险等级。

## 输入、结果与异常推演

下列中文内容示意同一结构化规则应生成怎样的审阅视图，不是独立维护的第二份规则正文。

| 情形 | 预期含义 |
| --- | --- |
| 指标 X 为 9.9 mm | 客观求值得 1 分，记录原观测及规则版本 |
| 指标 X 为 10 mm | 唯一进入第二档，得 2 分；沿用已有左闭右开边界 |
| 指标 X 缺失 | 缺少输入，不产生该项评分，不按 0 处理 |
| 指标 X 为 -1 mm | 超出声明值域，不能直接套入评分 |
| 指标 X 单位不明 | 输入不满足要求，不能猜单位；已确认的单位换算可另行确定性处理 |
| 同一对象有多条观测，尚无明确目标或选用口径 | 输入选择待明确；Agent 不自行选最新值或最大值 |
| 防护证据证明全部所需部位完整 | Agent 提交 complete、1 分及实际证据，校验通过并完成必要复核后冻结评分 |
| 防护证据证明一处缺失 | Agent 提交 incomplete、2 分及实际证据，按同一收口流程处理 |
| 只有部分部位的“完整”照片，其余无证据 | 不足以判完整，不能用模型猜测或置信度代替证据 |
| 当期证据互相矛盾，无法确定现场状态 | 待核对，不静默选择较低分或较高分 |
| Agent 给出未定义档位或 1.5 分 | 候选不符合已确认准则，拒绝该候选，不形成正式评分 |
| 工序条件明确不匹配 | 不适用，保留原因；适用条件本身缺失时不能视为不匹配 |

编制时的来源绑定回答“为什么有这条规则”；运行时的证据绑定回答“本次为什么得这个分”。两者同时保留，规范条款不能代替当前现场证据。

## 已确认的条款覆盖原则示例

审阅中列出采用规范内相关条款的去向，条款可按章节分组展开。不是每句话都要生成规则，但不能只有一条整份 PDF 引用便声称已经覆盖规范。

| 条款 | 示例处理方式 | 可用性含义 |
| --- | --- | --- |
| §A | 关联 demo-score-X | 自动评分规则已形成；每次运行仍需有效观测 |
| §B | 关联 demo-score-protection | 经批准的定性准则已形成；每次运行仍需实际证据 |
| §C | 人工核查项：核对指定对象的现场标识与记录一致性 | 保留核查对象、要求和证据；由人登记结果，不冒充自动判断 |

“人工核查项”保留明确要求并形成可追溯核查结果。若工作流依赖该结果，未完成时暂停相应部分；人工核查不等于取消约束。

其他条款可因有据可查的适用条件标记为不适用，或因信息不足、专业方法尚未登记而列为待补充/待扩展。后一类不能包装成已经覆盖；用户确认的可用范围须如实反映受影响业务。上述输入口径、覆盖清单及人工核查原则已获用户确认，具体文档字段与界面形式尚未设计。

## 与现有实现的接点

- [结构化规则与定性准则](../../../packages/contracts/src/records/index.ts)：复用现有评分字段及准则含义。
- [规则编制文档](../../../packages/core/src/scoring-rules/schema.ts)：现有评分侧成员、来源绑定及文档封装，不直接等同于新的工程规则集。
- [规则主规格](../../../openspec/specs/knowledge/structured-scoring-rules-and-applicable-rule-sets/spec.md)：区间端点、越界、冲突及判断准则校验沿用同一求值语义。
