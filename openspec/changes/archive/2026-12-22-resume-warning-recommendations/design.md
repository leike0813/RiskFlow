## Context

原任务 80f48674、8e1cedb5 通过部署候选查询均为 BUSINESS_BLOCKED measure-category-unbound。原策略只绑定一条外部事件。现场存在同区段多份资源和禁忌记录。

## Goals / Non-Goals

从原任务续办，保持人工采纳、权限、历史登记和模型预算。不引入新流程状态机。

## Decisions

IP-01 ResponseGenerationPolicyV1 增加可选 mechanismBindings，每项含 releaseRef（knowledge-release）、mechanismEntryId、riskEventCategory。按授权读取原识别记录，全部机理条目须在同一发布得到唯一一致类别。保留精确绑定优先和外部事件规则。措施与校验仍取原端口，按原事务保存类别、策略及候选。
IP-02 warning-response.generate-recommendation 复用提出建议权限和强制单元。payload 仅含 warningResponseTaskRef 和可选 siteContextRef。服务端按当前开放任务、单元、已登记预警、评估运行和操作权限确定来源。无现场引用先返回 sites 供核对，选定后复用 measureCandidates、ensureTask、createCandidate、validateAndRecord。等待返回原任务，重复调用仍查同一任务与回执。缺项返回具体原因，权限失败不暴露内容。自动评估缺项保留原因并汇总。历史终态不改写。
IP-02 候选父工件按登记区段和来源复验当前权限。校验工件在回执未命中时才写，避免重放时生成不同时间戳。
IP-03 Web 任务建议页签在无正式建议时核对现场，选择后一次确认，等待时沿同请求继续，成功刷新。会话存储只记命令标识和发起时间，按会话、工程、单元、任务及现场版本隔离。刷新后重新核对相同现场可继续。采纳独立。

IP-04 warning-read 可选返回 responseRecommendationRef。C26 通过 C27 现有建议读取权限，按任务实体及 warning_links 中的精确预警版本取最新正式建议。预警自身指向首次归集版本，后续归集仍可产生匹配建议。缺席或无权不展示，保留原预警。检查器经既有建议详情入口穿透，不向已结束的评估图补写 A8。

## Risks / Trade-offs

无映射、现场缺失或三项校验不通过时只阻断正式建议。部署测试仅在隔离副本新增合成策略版本，保留旧版本。
