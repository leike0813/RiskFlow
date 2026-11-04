# Verification

## 验收对象

- Change：`enable-first-source-file-upload`，`orchestrated-delivery`。
- 输入实现 HEAD：`4043a5d6c4faff69c3705d2759307939e6617502`。
- 最终产品 HEAD：`4043a5d6c4faff69c3705d2759307939e6617502`；其后的任务勾选、规格同步和实际验收记录不改变产品代码。
- 验收 Agent：当前主 Codex，按已批准 D-05/IP-05 承担最终核验与一次限定安全检查；无重复 Finalizer 或审计派发。
- 已读取 apply 返回的 proposal、三项 delta specs、design、implementation-plan 和 tasks，并核对最终代码、真实 HTTP/浏览器回归及同实例 UI 证据。

## 结论

**PASS，边界为本 change 的首份文件选择、确认、登记、目录刷新和原件读回。** 4/4 任务、3/3 新增 Requirement、FU-S01～08 和 IP-01～05 均有对应实现及证据；没有待执行的本范围必需审计。可见 UI 重验已经执行，不以待执行计划作为 PASS。

该结论不是整轮业务验收通过，也不是用户已确认 CW-UI-0012 解决。资料未解析、未清洗；真实重验中新暴露的接入处理关系读取 500 和区段名称呈现问题已另记 CW-UI-0014/0013，未扩展本 change 为处理关系、转换或清洗修复。步骤 4 整体和后续步骤仍未通过。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 实现及可运行证据 | 结果 |
| --- | --- | --- |
| 工程资料目录能够从空态接入第一份文件；FU-S01；IP-04 | `SourceUploadForm.tsx` 在 PageStateView 外提供真实 File 输入，`api/sourceUpload.ts` 仅确认后读取文件并使用原客户端。`engineering-workspace.spec.ts` 的首份文件用例验证取消、单次提交、目录和精确原件；本轮可见 D01 从 0 到 1，详情及下载 3379 字节与 T01 原文一致 | 通过 |
| FU-S02；IP-04 | 新用例取消后上传请求数为 0，确认一次后为 1；ConfirmButton 继续用原 scope/intentRevision 使文件、工程及表单变化后的旧确认失效，同键重试消费冻结 File | 通过；未另建确认状态机 |
| FU-S03；IP-01～04 | 共享 strict Schema、前端选择阶段限额/格式校验、后端陈旧 409、超限 413及原安全失败；原确认器显示失败并保留表单，成功明确未解析/未清洗 | 通过；原资料无覆盖/删除路径 |
| 文件接入具有专用有界传输接缝；FU-S04；IP-01～03 | `source-upload.ts`、`SourceFileUploadServiceV1`、`app.ts`。entrypoints 的真实 PG/HTTP 用例覆盖同键同输入返回同 refs/唯一版本，同键改元数据或实际字节均 409；复用 C04、C11 和 C06 原指定可见收口 | 通过 |
| FU-S05；IP-01～03 | 当前会话/工程/原写分支授权先于工件写入；单文件 10 MiB，路由 14 MiB JSON，其余原上限保持。真实 HTTP 覆盖无 Cookie 401、纯系统管理员 404、未知及跨工程区段 404、跨源 400、主体注入/坏 base64/不支持扩展名 400、超限 413、原件越权 404；原会话闸门保持改密前限制 | 通过 |
| FU-S06；IP-03 | 唯一系统路由目录同时激活 `/api/v1/projects/:projectId/source-files` 和 OpenAPI；`http-shell.test.ts` 缺上传 port 时路由及 OpenAPI 均缺席，entrypoints 验证基础宿主实际激活。`api-ports.test.mjs` 保持完整宿主 provider 检查 | 通过 |
| 基础工程维护包括文件登记及原件访问；FU-S07；IP-02～03、05 | start 的基础/完整分支注入同一服务；原件复用 `SourceOriginalReaderV1`。空绑定 PG/HTTP 用例和本轮无模型/Worker的正式 API 都完成登记及原件；登记不调用转换或模型 | 通过 |
| FU-S08；IP-05 | 产品提交后更新同一本轮实例，清单及两份真实 tar 核验通过；保留 DB、秘密、原件根、工程与空间、Chrome profile。可见 UI 正常恢复原负责人会话并从资料目录继续，未重建前序对象；只经文件控件和确认产生一条 D01 上传 | 通过；用户核验仍待反馈 |

工程命令与最终结果：

- `NODE_OPTIONS=--max-old-space-size=8192 pnpm exec vitest run scripts/deployment/entrypoints.test.mjs`：97/97；最后增加跨工程边界后，`-t '空白安装经真实管理 HTTP'` 再通过 1 项/跳过 96 项。
- `NODE_OPTIONS=--max-old-space-size=8192 pnpm exec vitest run scripts/deployment/api-ports.test.mjs apps/api/test/http-shell.test.ts`：74/74。
- `NODE_OPTIONS=--max-old-space-size=8192 pnpm exec playwright test -c playwright.config.ts --project=chromium --output=/tmp/riskflow-upload-browser-verified apps/web/test/browser/engineering-workspace.spec.ts apps/web/test/browser/read-only.spec.ts`：最终 46/46，无重试失败；独立 PG/浏览器夹具，不读写本轮业务库。
- `NODE_OPTIONS=--max-old-space-size=24576 pnpm build`：通过。最终前端权限读取顺序修正后，`pnpm exec vite build apps/web` 和全量 `pnpm typecheck` 再通过；类型检查命令收口输出 `TYPECHECK_OK`。
- 本次生产/测试 TS、TSX、MJS、CSS 的 eslint/prettier 检查通过；最终表单和只读用例再检查通过；`git diff --check`、`openspec validate enable-first-source-file-upload --strict` 通过。无新依赖和迁移。
- 使用正式 `node scripts/deployment/release.mjs <本轮新manifest> <releaseRoot>`：退出 0，`release verified: 2 artifacts`。新 API 显示 `administration-api/running`，不启动开发服务器。
- 同步后 `openspec validate --specs`：47/47。Web 和部署主规格分别 strict 通过；HTTP 主规格 strict 仍报原 `requirements[15]` 超过 500 字符的 WARNING（与产品检查点中的同一块逐字一致），未修改无关旧规格来消除此告警；本次 change strict 通过，三项新增需求与 delta 逐块一致。

工程日志和可见现场保存在 `/home/joshua/.local/state/riskflow/acceptance/cw-v2-ui-round2-20261104-cDXTdK/evidence/`；详见本轮 `references/acceptance/cw-v2-ui-round2-20261104/验收记录.md`。上传回执为 `s_3370eddc31424ba66b47a63d98fa1252@1`，可见 UI 原件 GET 200，下载逐字节一致。密码、Cookie 和 base64 载荷不写入证据。

最终核验未再修改产品；实现核验中发现并修正的缺陷已包含于上述产品 HEAD：C04 同键冲突正确映射 409、上传结果 waiting 分支收窄、成功确认不被表单清空提前关闭、只读账号先读能力再避免管理目录查询。测试输入由 Uint8Array 改为 Playwright 支持的 Buffer。中间浏览器运行有一次共享输出目录导致 trace 文件丢失，最终改为独立输出取得 46/46；错误 Vite 根目录调用和临时发布 helper 同名触发 CLI 提示已按正式入口重跑成功，没有隐藏失败或将其算作产品通过。

## 限定审计

按 D-05/IP-05，主 Agent 对新增上传边界做一次限定安全检查，结论通过：

1. Cookie 与路径工程在服务端注入；strict 请求拒绝 actor、授权、内部工件/存储字段。只有当前 engineering-data.write 分支决定写入，系统管理员不默认获得工程业务权；只读账号无上传控件。
2. C06 空间定位限定 projectId，授权后比较工程与空间的精确业务修订；跨工程、未知和无权目标保持安全失败。未读取全项目或全库资料来证明来源。
3. 10 MiB 解码限额、规范 base64 和受控文件名/媒体类型在边界校验；专用 14 MiB HTTP 限额不扩大其它请求。登记支持的文件类型不意味着绕过 MinerU/原生转换的格式安全校验。
4. 子操作使用工程加幂等键确定身份，沿原工件内容冲突和登记事务收口；相同冻结命令不重复登记，同键异元数据/字节拒绝。中间受限工件或快照可保留，不声称跨模块事务全部回滚。
5. 元数据主体取当前授权，原件、来源版本及指定可见均由既有模块登记；读原件逐次授权，越权原件测试 404。真实 UI 下载来自产品链接，无文件系统读取后注入页面的旁路。

证据为服务/路由/部署代码核对、97/74 项测试及补充安全用例、46 项浏览器与本轮原件读回；没有剩余的本范围安全核对事项。

## 后续注意事项

- 当前实例仍无解析/清洗配置或启动入口验收；只接入了 D01，剩余 T01 资料、监测与后续业务都未执行。新出现的关系查询 500 需要后续单独定位，不能据原件可读推断处理流程可用。
- CW-UI-0007～0011 保留。CW-UI-0013 的区段仅显示内部编号，CW-UI-0014 的处理关系读取 500 均有实际证据，未在本次顺带修复。
- 该发布是本机 synthetic-acceptance 工作区构建快照；未验证完整离线介质、跨 VM、签名、桌面兼容、禁网或 GPU。Vite 仍提示部分 bundle 超过 500 kB；无本次构建失败。
- 当前 UI 已停在精确资料详情并展开原件，等待用户亲自核验；没有代填用户接受、继续后续步骤或声称整轮完成。
