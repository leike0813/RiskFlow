## MODIFIED Requirements

### Requirement: C34 只读分支必须进入唯一 HTTP 路由目录

系统 MUST 登记 `POST /api/v1/projects/:projectId/queries/risk-assessment.read` 与 `POST /api/v1/projects/:projectId/queries/warning-response.read`，分别映射独立只读端口、strict 请求/结果与既有同名能力。运行路由与 OpenAPI MUST 从同一目录派生，未注入端口时不激活。客户端只提交既有查询传输信封及闭合 payload，工程/主体/授权由服务端组装；不增加能力枚举、错误码、通用执行入口或传输信封。（RA-S1～RA-S7）

处置子记录定位 MUST 作为原 `warning-response.read` 内的闭合只读操作公开；请求只接受已声明种类的精确对象与可选任务引用，版本缺省仅沿已有对象自身版本解析。HTTP 不自行反查跨域数据、不接收任意 kind／路径／SQL，不把来源权限或任务存在性错误变成独立成功。正式部署与浏览器宿主 MUST 注入同一所属读实现。

#### Scenario: 注入与未注入保持一致
- **WHEN** API 分别注入或未注入两个只读端口
- **THEN** 运行路由及 OpenAPI 同步出现或缺席，对应操作只调用声明端口

#### Scenario: 契约越界或无权
- **WHEN** 请求包含客户端授权/主体字段、未知操作、超界分页或跨工程引用
- **THEN** 返回既有 400 或不可枚举授权/不存在失败
- **AND** 不读取正文或调用写端口

#### Scenario: WR-H-S01 精确定位保持原查询边界
- **WHEN** 有效会话提交合法子记录定位，或当前来源权限已失效
- **THEN** 前者按原只读端口返回精确配对／已证明独立形态，后者沿原同形拒绝
- **AND** 不新增 HTTP 旁路、业务回执或客户端授权字段，技术故障不伪装为未关联

## ADDED Requirements

### Requirement: WR-H-R1 任务关闭必须进入唯一正式命令目录

系统 MUST 在唯一闭合目录登记 `POST /api/v1/projects/:projectId/commands/warning-response.close-task`，绑定公共 `close-task` 分支、既有 `warning-response.record` 能力、预警处置记录端口及 strict 请求／结果 Schema。运行时路由、Web 分支与 OpenAPI MUST 同源；端口未注入时不可伪装为可用。Cookie、同源、请求大小、当前工程／空间／来源授权、安全错误、命令身份及幂等语义沿既有边界。HTTP 只分派领域关闭，不自行改状态或创造解除事实。（RA-S7）

#### Scenario: WR-H-S02 正式关闭与安全重试
- **WHEN** 当前有权会话向关闭路由提交原命令信封和合法精确任务／原因，或响应丢失后原样重试
- **THEN** 所属领域用例返回同一新 closed 引用，运行时与 OpenAPI 描述一致
- **AND** 不重复关闭、不覆盖当前版本、不引入第二套幂等缓存

#### Scenario: WR-H-S03 伪造输入或缺失端口
- **WHEN** 请求附带 actor、授权、自由字段、客户端状态，或者记录端口未注入
- **THEN** 非法请求在领域调用前拒绝，未注入入口不激活且不出现在 OpenAPI
- **AND** 无权和不可见目标保持原同形拒绝，不泄露数据库或私有闭环正文
