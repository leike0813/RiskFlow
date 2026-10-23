# 规格定稿形态与 OpenSpec change 切分

Type: grilling
Status: resolved
Blocked by: 05, 06

## Question

本 effort 的终点是规格本身。规格要写成什么样、后续按什么顺序切分成 OpenSpec change，需要在最后定下来。

**确定规格文档的形态（章节结构、验收口径、与既有 prototypes 文档的存废关系），以及把它切分成若干个可独立施工、独立验收的 change** —— 需要定下来。

具体要回答：

1. 规格文档写在哪？建议 `.scratch/riskflow-master-plan/prototypes/` 下与既有文档同处，还是另立位置？章节结构如何组织（目的地结论、设计系统三层、映射表、原型结论、后端变更、验收口径）？
2. 既有 UI 文档哪些被取代、哪些继续有效、哪些标为 drift？
   - `full-product-ui-spec.md`（307 行，七项导航 / 五类骨架 / 七态 / 57 页清单 / 角色×界面矩阵 / 20 条验收要点）
   - `product-information-architecture.md`（原始八项导航 IA 决议）
   - `report-screenshot-design.md`（468 行，五张汇报图逐屏像素级规格）
   - `prototype-v2-guiding-plan.md`、`prototype-v2-handoff-m3.md`
3. 切几个 change？切分依据是什么（按设计系统 / 按业务域 / 按页面批次）？每个 change 的边界、依赖顺序、以及各自的验收证据要求。
4. 每个 change 对 `openspec/specs/web/*` 的影响：哪些 capability 需要新增 spec、哪些需要 delta、哪些现有条款与新规格冲突需先修 drift？
5. 时间线约束：这套 change 要不要赶在 C37/C38 私有化部署功能验收之前落地？若是，哪些必须前置？
6. 规格的完成判据是什么 —— 满足哪些条件就认为"地图到达目的地"，可以停止？

产出是规格定稿计划 + change 切分表；本票不写规格正文，正文在规格定稿时按此结构落盘。

## Answer

产出资产：[UI 重做规格 · 主文档](../../riskflow-master-plan/prototypes/ui-redesign-spec.md)。

**规格形态**：一份主文档、八份章节附件及 27 页一次性原型。附件为用语、页面映射、设计系统、GAP 重判、路由、后端清单、停靠区、演示叙事；主文档组织结论和实施责任，不复制附件正文。`CONTEXT.md` 已补三词。

**Capability 按行为所有权保持稳定**：保留现有四个 `web/*` capability，以 delta 更新其入口、详情与决定契约；导航变动不要求 capability 同名或整份 superseded。只为新增设计系统、仪表盘、搜索与聚合行为新增 `web/design-system`、`web/risk-overview-dashboard`、`web/search-and-dock`。

**横切规格不得遗漏**：CH-2 对 `platform/web-shell-interaction-primitives` 的七导航、单值骨架和旧停靠面板作 delta，保留权限、七态、统一确认及焦点边界；已有 `web/*` 的重复七导航条款改为引用 shell。复核与 Agent 行为仍由原 capability 拥有，不因进停靠区重新定义。

**并行边界**：多个工作包触及同一 spec 时按 Requirement 合并，由集成方检查覆盖与丢失；不能为了避免合并文件而重组领域能力。

**九个工作包与构建顺序**：CH-1 设计系统 → CH-2 公共壳层／导航／路由接缝与 B-6 → CH-3…CH-8 各业务域；CH-9 搜索与停靠区可在 CH-2 后并行开发，但最终六导航组合发布须等 CH-3…CH-8 的承载就绪。B-4 在 CH-7 复用现有四类正文、核对实际缺字段与精确实体解析，不新建四套记录 Schema。

**发布责任**：CH-2 不提前删除旧入口或发布指向未交付目标的六导航。各业务 change 在新承载的真实权限、正文、历史深链及原命令验收通过后，原子切换对应地址与调用方；CH-9 负责待办／助手及六导航组合启用，原复核入口保留到其替代面可用。旧地址长期精确解析，不保留重复旧页面实现。

**授权先于界面切换**：CH-2 一并闭合实际缺少的读面授予和 `review-todo.read`。该专用位仅控制聚合入口，不替代来源对象授权、不扩大 reviewer 的 Agent 权限。业务域验收必须覆盖有本域权而无其它域权的角色。

**依赖**：`antd` 在 CH-1 声明（`AGENTS.md` §5 要求版本、引入原因、移除条件；移除条件是「若施工期评估覆写成本超过自建则退回自建」）。

**时间线**：不绑定 C37/C38。**核实 C38 已于 2026-10-18 归档，结论 PASS，明确排除 F-01–F-05**（目标 GPU、禁网跨 VM、多平台安装、合同最终交付）。九个 change 按自身节奏推进。

**既有文档逐份标状态**（不删文件）：`full-product-ui-spec.md` 与 `product-information-architecture.md` 被取代；`report-screenshot-design.md` 降级为截图派生文档；`desktop-client-architecture.md` 保留；`agent-native-operating-contract.md` §14 保留（停靠区扩为双页签后需 delta）；`prototype-v2-*` 与 `demo/v2/**` 仅参考；`screenshot-content-inventory.md` 保留。

**原型采纳边界**：不采纳自绘标题栏拖拽区和 CSS 窗口最小尺寸令牌；左导航 152px／48px、右停靠区 22rem 和桌面缩放用例以设计系统为准。旧地址解析不再绑定 C38 期限，按票 09 长期保留领域身份与版本。

**完成判据分层**：本轮只交付决议与 planning 输入，不宣称九个 change 可直接 apply。后续各 change 必须按项目 workflow 补齐固定基线、文件／符号清单、Requirement／Scenario／IP-ID、依赖和真实验证命令并满足 `applyRequires`；最终发布另须通过新旧入口原子切换与 CH-9 组合验收。原型非空、静态文档齐备或编译成功不等于功能完工。

**CH-4 实施落点**：[redesign-engineering-workspace](../../../openspec/changes/redesign-engineering-workspace/proposal.md)。工程承载与四条专用 HTTP 接缝按 IP-01～IP-07 实施；验收修复闭合权限交集、精确引用、读改版本、完整续页、历史只读、空间和资料访问维护、独立故障及接入深链。工程开通与访问维护复用原命令和事务，接入仅组合所属窄读，不扩展上传/解析启动，不提前启用六导航。实际行为、HTTPS Cookie 与原生缩放证据及未覆盖范围见 [verification](../../../openspec/changes/redesign-engineering-workspace/verification.md)。

**CH-5 实施落点**：[redesign-identification-workspace](../../../openspec/changes/redesign-identification-workspace/proposal.md)。使用 `orchestrated-delivery`；IP-01～IP-06 保留六条识别地址、真实续页、精确详情、详情内追溯、永久旧地址、正式图谱与只读模型。核验修复上下文清理、版本保真与工件错误分类后，经用户批准增加 D-10 / IP-07：按记录冻结输入恢复机理发布，风险/追溯入口贯通机理库精确发布及条目；局部上下文错误不抹正文。仅扩原结果与治理精确承载，不新增 HTTP 分支、权限、依赖或迁移，不提前启用 CH-9。核验输入 HEAD 为 `6ffde5d0551f5db64e78f5a1f3ae4abdeeecf2eb`；原施工基线及本轮未提交变更、实际行为和取证边界见该 change 的 implementation-plan 与 verification。

**CH-6 实施落点**：[redesign-assessment-workspace](../../../openspec/changes/redesign-assessment-workspace/proposal.md)。固定施工基线 `c3089727e1b22b16d51ccfab9689899cab08dfd5`，使用 `orchestrated-delivery`；IP-01～IP-06 已实施并完成范围内核验修复，承载统一标题与三个二级入口、就地初评／重评、统一记录与重评历史、同页冻结解释与共享矩阵、永久旧地址与原运行／质量。修复精确选择回退、完整变化引用增删、空间与游标失效、真实续页、前驱版本链接、独立错误与局部滚动；裸运行解析先限定所属登记目标，稳定启动身份与状态版本分离。一次限定审计及真实 PG／浏览器／原生缩放证据已闭合，未新增 HTTP 路由／端口／权限／依赖／迁移，不提前启用六导航。核验输入 HEAD 为 `1a7caa071a8d794613af5e323440b6384fa58b68`，最终对象含本轮未提交修复；实际命令、失败后修复回归、识别域重试波动及未覆盖范围见 [verification](../../../openspec/changes/redesign-assessment-workspace/verification.md)，不将当前工作区冒称为已提交交接检查点或甲方验收。

**CH-9 实施落点**：[deliver-search-dock-and-navigation](../../../openspec/changes/deliver-search-dock-and-navigation/proposal.md)。使用 `orchestrated-delivery`，固定基线 `366242a84c6b7d4731be7f384a4fa7c768c145ad`；IP-01～IP-07 承载五类搜索、四来源待办、待办／助手双页签、助手四段共享正文、统一复核正文与六导航及系统管理用户菜单的同版组合。五个搜索来源与四个待办来源各自新增窄读并按所属分支当前判权，组合层只组合不重复裁剪。搜索为所属SQL正式字段字面子串；待办只报本页已加载可见数量，预警在无冻结矩阵顺序时保留真实level标识与 `comparability:"unavailable"`。旧 `/review-audit`、`/review` 根与两旧identification模板永久解析，audit／trace／runs子路径不被根转换吞掉。真实PG组合证据见 `packages/adapters/test/workflow/postgres-search-dock.test.ts`。

**CH-7 实施落点**：[redesign-warning-response-workspace](../../../openspec/changes/redesign-warning-response-workspace/proposal.md)。使用 `orchestrated-delivery`，固定基线 `75c6a86fb806d213fa27ecf4e4d21bc6231dca19`；IP-01～IP-06承载七关系／八环事实、共享正文、精确所属解析、双版本永久旧地址和合法独立行动，以及只停止归集的人工关闭与000060迁移。核验修复关闭重放当前授权、精确版本存在性、独立反馈定位、多层锚点续页、C41终局决定身份、附加来源故障与冻结策略读取、正式宿主reader和Outbox事件接线、双空关闭列约束及界面取消／迟到响应、监测控件名称和真实局部滚动。复用既有能力和分支授权，不扩大现场人员关闭权；校准逐项查看、整体决定，不启用CH-9组合。

验收输入HEAD为 `cb02448be3232dcb2d10fa827426058f0794f76c`，最终对象包含本轮未提交修复。14条Requirement、39个Scenario及IP映射沿施工图核验；实际命令、失败修复、限定审计、真实HTTPS浏览器与原生缩放证据及未覆盖边界见 [verification](../../../openspec/changes/redesign-warning-response-workspace/verification.md)。不将工件就绪、已勾task或当前工作区冒称为已提交交接检查点、甲方或正式部署验收。

**CH-8 实施落点（已实施并复验修复）**：[redesign-governance-workspace](../../../openspec/changes/redesign-governance-workspace/proposal.md)。使用 `orchestrated-delivery`，固定施工基线 `94ff443b1a74845d0345dc89bc6513bbb04c53db`；D-01～D-10／IP-01～IP-06 覆盖治理根、知识正文与精确版本、审计报告及独立授权。14/14 项任务已勾选，8 条 Requirement、24 个 Scenario。复验修复精确选择和条目校验、七配置局部状态、完整业务字段、审计稳定续页、报告真实预览续页及新工件下载、正文撤权与技术失败分类；补真实 C17 提交／复核／发布的规范和案例正文取证。用户批准在原预览载荷增加可选 cursor，不新增端口、权限、依赖或迁移；知识保持只读，六导航和停靠组合仍归 CH-9。最新命令、运行证据和未覆盖边界以 [verification](../../../openspec/changes/redesign-governance-workspace/verification.md) 为准；原证据保留，新证据独立存于 `evidence/recheck-2026-10-22/`。未提交工作区不冒称 Git 交接检查点；合成样本不代表甲方或正式部署验收。

**CH-9 规划落点（尚未实施）**：[deliver-search-dock-and-navigation](../../../openspec/changes/deliver-search-dock-and-navigation/proposal.md)。使用 `orchestrated-delivery`，施工基线 `366242a84c6b7d4731be7f384a4fa7c768c145ad`；D-01～D-12／IP-01～IP-07覆盖五类关键词搜索、四来源有界待办、双页签、共享助手四段、精确复核全屏及六导航原子切换。搜索采用所属正式字段的字面子串；待办不伪造工程总数或风险等级序，原历史复核筛选／逐项批量命令保留。新增两个只读HTTP分支，角色策略v5仅加搜索入口，无新能力位、依赖或迁移。规划是否apply-ready以OpenSpec实际 `applyRequires` 和严格校验为准；不创建verification、不勾实施task，不把规划当功能验收。
