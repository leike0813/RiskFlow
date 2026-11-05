## ADDED Requirements

### Requirement: UTF8纯文本按真实行序解析并保留定位

系统 MUST 接受 text-plain 转换输入和 text/plain 原件，包括按纯文本处理的 Markdown。解析 MUST 严格使用 UTF-8，保留有内容行及行内字符，使用真实一基行号形成 record 定位，不虚构页码、表格或置信度；空白及非法编码不得返回空成功。原资源限制、512码点分块、JSON-LD校验、资料段登记、权限、版本和审计 MUST 继续适用。

#### Scenario: SP-S01 原登记Markdown可直接解析

- **WHEN** 有权用户对已登记的UTF-8 Markdown原件确认解析
- **THEN** 从同一资料版本的原件形成text-plain转换、JSON-LD和资料段，文字及行号可追溯，不要求重复上传格式副本

#### Scenario: SP-S02 非法文本或越界输入拒绝

- **WHEN** 纯文本含非法UTF-8、没有内容或超过原资源限制
- **THEN** 转换失败并保留诊断，不登记部分成功资料段，不执行文档中的脚本或链接
