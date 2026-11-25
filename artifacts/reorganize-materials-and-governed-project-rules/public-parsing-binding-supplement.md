# 公共解析正文绑定补充方案（2026-11-10 已批准）

本方案闭合 D-02/D-03/IP-05 的公共解析身份，支撑已批准的公共原文检索；不增加资料分类、审批或解析算法。

用户已于 2026-11-10 明确“采纳”本方案。以下内容已同步到 D-03/D-04、IP-01/IP-05/IP-10/IP-11/IP-12、相关 delta specs 与 tasks；本轮只同步规划工件，不修改生产代码、不勾选任务、不创建 verification。

## 已核实的缺口

公共原件、成功解析、发布及读取资格已经有系统归属，但 C12 的 `SourceProcessingInputV1`、`ParsedDocumentV1`、`NormalizedDocumentV1` 和 JSON-LD V1 正文仍按工程来源组织：输入要求非空工程空间，正文块、关系和证据片段重复绑定 `sourceVersionRef`。实际 `documentArtifactRef` 指向这种 JSON-LD 正文。

公共资料没有工程来源或空间。现有合成公共夹具只登记简略 `segments` JSON，已明确标注为合成结果，不能用它证明正式公共解析。新读取器能够拒绝该简略结构，但不能通过伪造工程、空间或 source-version 将其转成合格正文。

## 建议采用的契约

1. **公共转换使用真实资料绑定。** 在现有 C12 Schema 中新增 `MaterialDocumentConversionInputV1`：`ownerScope`、`materialId`、精确 `originalRef`、已登记 `parseResultRef`、真实原件工件引用及解析器/策略引用。公共调用不携带工程来源或空间。工程 V1 输入和历史引用保持原读取方式；只有适配层使用系统命名空间记账。

2. **JSON-LD V2 正文独立于工程。** 新正文固定 `schemaVersion: "2"`，在根元数据保存上述资料绑定及精确段集合引用；正文块、关系、证据片段引用同一根绑定，保留真实 blockId、段 ID、坐标、顺序、邻接、表格及置信度，不重复伪 source-version。系统资料没有空间数组；工程归属若使用该格式则保存真实工程空间。旧 JSON-LD V1 不改写、不补造字段。

3. **复用原解析和规范化逻辑。** MinerU/原生 CSV、XLSX 仍先产既有 DraftParsedDocumentBody，再按真实原件/解析绑定。抽取共用的布局、文本分块、实体关系和质量校验逻辑；V1/V2 仅分别装配身份与根元数据。禁止先造一个临时工程身份再转换成公共正文。TXT 继续原生读取，PDF/图片/DOCX 继续 MinerU，不改变算法或服务协议。

4. **段集合固定到实际解析。** V2 正文同时保存段清单（真实段 ID、定位和所含块 ID）；段集合引用由已登记解析成果确定并核对。公共段不写入需要工程归属的 C11 表，不添加伪空间；公共精确段、表格和邻块通过该不可变正文读取。工程 V1 的 SQL 段集合及旧深链继续沿原 reader。

5. **复用 materials 解析台账和原事务。** 公共请求先在 `material_parse_results` 登记请求顺序和 queued 状态，使用实际原件/归属/当前维护资格。成功保存实际 C04 V2 正文、段集合和质量结果，失败保留原成功成果；完成顺序和显式纠错仍按现有契约处理。同 Hash 重解析不产生新版资料或自动改规则。现有表可保存上述引用，无新增数据库迁移。

6. **正式读取按版本联合。** `MaterialArtifactReader`、公共阅读器、编制工具和 C20 索引消费唯一的 V1/V2 正文联合，按原件及精确解析读取，不用 current/latest 替代历史。V2 表格保留真实格坐标和首行原文作为上下文，不将其机械解释成确定业务字段。无法定位或解析不合格时明确失败，不生成伪段或占位正文。

## 实施范围

全部位于现有允许集：

- `packages/core/src/engineering-data/context-source/{schema,source-processing,source-upload,index}.ts` 和 `packages/core/src/engineering-data/document-conversion/{schema,service,index}.ts`：真实公共转换输入、V2 正文、共用规范化及旧版联合。
- `packages/adapters/src/materials/{postgres-material-store,material-reader,index}.ts`：同一解析台账的公共请求/完成及精确读取。
- `packages/adapters/src/engineering-data/document-conversion/{structured-document-converter,parsers,schema,index}.ts` 及 `mineru/{schema,source,mineru-document-parser}.ts`：公共原件经现有草稿解析协议处理，当前资格和系统技术上下文不冒充业务工程。
- 现有 `context-source`、materials、编制、C20 和正式部署组合调用方按 IP-05/08/10/11/12 接入版本联合；公开路由和 UI 不额外增加审批。
- 扩展已有 `core/test/engineering-data/document-conversion.test.ts`、`adapters/test/engineering-data/document-conversion.test.ts`、materials/编制/C20/部署和阅读器测试，不新增依赖、迁移或测试目录。

采纳后同步 D-03/D-04、IP-01/IP-05/IP-10/IP-11/IP-12、相应 delta specs 和 tasks，再实施新正文契约；任务进度仍按真实行为和证据勾选。

## 必须取得的证据

- 独立空库只有管理员和公共资料时，原生 CSV/XLSX 可完成真实解析；工程、空间、工程成员表保持为空，原件/解析/段/坐标均可精确读取。
- PDF/DOCX/图片复用真实 MinerU 协议；工程测试与真实服务验收分别记录。
- 同原件两次解析成果独立，晚完成和失败不覆盖当前成功投影，普通重解析不触发规则失效；历史 V1 工件和旧段链接仍可读。
- 公共正文可直接编制和索引，无需全书知识提炼；首行/单元格/邻块均来自同一精确解析，不能跨成果或权限读取。
- 解析、审计、C04 或完成登记失败无成功业务回执；合成简略结果不能冒充正式 V1/V2 正文。
