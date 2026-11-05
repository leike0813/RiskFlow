## MODIFIED Requirements

### Requirement: UTF8纯文本按真实行序解析并保留定位

系统 MUST 接受text-plain及Markdown原件，严格使用UTF-8并保留原文和来源行范围。TXT按自然段组织，Markdown按真实标题、段落、列表、代码和表格组织；不虚构页码或置信度。来源单元和512码点文本块分别成立，原资源、JSON-LD校验、段登记、权限、版本和审计继续适用，旧转换仍按原事实可读。

#### Scenario: SP-S01 原登记Markdown可直接解析

- **WHEN** 有权用户对已登记的UTF-8 Markdown原件确认解析
- **THEN** 从同一原件生成JSON-LD和资料段，文字及行范围可追溯，不要求重复上传格式副本；重新解析已成立结果时创建新版本而不覆盖历史

#### Scenario: SP-S02 非法文本或越界输入拒绝

- **WHEN** 纯文本含非法UTF-8、没有内容或超过原资源限制
- **THEN** 转换失败并保留诊断，不登记部分成功资料段，不执行文档中的脚本或链接
