# 调查依据

## 当前事实与复用选择

合成样本，待甲方复核。14:43:56 运行 3bbae4a1f1 停在 A2，waiting_ref.missingKinds 仅 knowledge。标准化风险 169f1eda0 的 processNodeId 为 node-04-盾体扩径。发布 09ff63a829f9 覆盖五节点，ac3de98e702b 仅 node-05，共用下穿铁路段的 scopeId。

## 能力缺口与证据

scripts/deployment/composition/assessment.mjs 的 prepare 只聚合区段。packages/core/src/project-rules/service.ts 的 scopeCoversContext 对 risk-event 不比较节点。相同 scopeId 的两套均入选，导致等待。

## 影响方案的未知项与实验

复用已授权的 identificationRead.read 的 record-read 和运行范围的 releaseRef。检查无权限、外部事件、不同区段及两个发布确实都覆盖节点的结果。

## 结论与承接

仅在首次准备未冻结输入时执行。原选择属于识别，不能移作评估选择。

实机 workflow.resume-run 返回 404。03-reshape-command-and-read-surfaces D-03、D-22 明确工作流通用控制已内部化，浏览器测试拦截旧路径掩盖了缺失。部署已提供 workflow.resumeRun。
