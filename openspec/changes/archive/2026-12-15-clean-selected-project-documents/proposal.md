# Proposal

## Why

单元识别读取最近一份完整准备。资料目录可多选，但处理入口一次只能冻结一份资料，分次清洗会使后一次准备缺少先前的施工依据。

## What Changes

- 在已选资料中确认同批次清洗，复用现有查询、命令、任务和完成确认。
- 按完整来源及转换恢复本人的任务，保留单份解析和清洗。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/http-command-query-sse-shell` 支持精确多份清洗目标及接续。
- `web/engineering-and-knowledge-ui` 从资料多选进入联合清洗。

## Impact

Web、工程工作区契约、资料处理适配器及 PostgreSQL 清洗查询。仅补齐 RI-S1～S2 已有多文档准备的入口，沿用数据层、授权、审计和预算，RA 计算不变。无新增依赖、路由、迁移或历史数据重写。
