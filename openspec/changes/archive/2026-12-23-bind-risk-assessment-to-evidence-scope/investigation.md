# 调查

## 当前事实与复用选择

buildIdentificationWorkPlan 和候选收口保留完整范围。原 readDeploymentRiskScopes 已验证运行、风险版本和全部授权。source_segments 以 source_segment_id 为主键，source_versions 绑定资料版本。

## 能力缺口与证据

组件实测 A、B 对应 A、B，登记 A+B 对应无匹配。详见 rebuild-engineering-assistant-conversations/delivery.md 17:57 记录。

## 影响方案的未知项与实验

用原 PostgreSQL 接缝夹具验证工程、版本、段与可见性，配对器保留唯一匹配要求。现有单元入口一次只准备一个区段。

## 结论与承接

IP-01 只收窄评估目的地，不能缩小鉴权范围。IP-02 复查配对与补证边界。
