# 广白业务验收工具包

用户亲自完成一轮验收并核验，在同一工程切换操作员和项目管理员账号。合成样本，待甲方复核。案例包[执行顺序与状态词](../芳白城际广白区间-v3/04-验收用例与取证/README.md)约束来源、知识发布、输入分组和证据使用。原包只读，矩阵的八种初始状态沿用原义。

## 开始前

沿用[功能验收手册](../../../deployment/ACCEPTANCE.md#当前接入)的测试默认模型 `DeepSeek-Flash`。在私有配置中核对 `modelId`、模型版本、部署引用和预算中的部署引用，再启动新任务。已有任务按冻结引用续办。

开发走查按[步骤与观测时刻映射](步骤与观测时刻映射.md)核对可用步骤。正式验收要等 01 至 06 归档，重新核对案例包和生产构建，单独建库。自检改过的口令、开发环境账号和演示数据不能带入正式批次。

## 操作顺序

在仓库根目录确认生产构建已更新，Docker、Chromium 和部署所需服务可用。先在临时目录试跑。自检通过表示官方初始化、空白断言、登录和强制改密可用，业务模型与工程配置还需单独验证。

```sh
CHECK=$(mktemp -d)
node scripts/acceptance/guangbai/environment.mjs --batch "$CHECK" --selfcheck
```

正式开始时只建一次批次。中断后可恢复原批或用隔离副本续验。保留原判和失败，按编号合并实际回执，说明版本、账号、实际操作者和入口。助手可按授权代办全部业务操作。修复后只复验受影响项。不同事件不得拼接，接口行为不代表网页走通。使用桌面 Chrome 时先执行 `export RISKFLOW_BROWSER_EXECUTABLE=/usr/bin/google-chrome`，以便记录实际浏览器版本。以下环境进程须持续运行，另开终端取证时沿用同一批次目录。

```sh
DAY=$(date +%F)
BATCH="artifacts/acceptance-$DAY"
node scripts/acceptance/guangbai/create-batch.mjs --date "$DAY"
node scripts/acceptance/guangbai/environment.mjs --batch "$BATCH"
```

1. 核对 `environment.json` 中的空库回执、正式迁移版本及构建标识。用输出的 `baseUrl` 打开真实 Chromium，核对实际浏览器版本与 `host.json` 一致。初始系统管理员通过输出的 `login` 和私有 `passwordFile` 登录改密，经界面开通工程与两个角色互斥的账号。
2. 初始配置仅支持管理。按本次工程标识和实际部署准备完整业务配置，放在输出的 `configFile` 同目录下的 `business.json`。配置沿用官方格式，将批准的策略目录文件放在该私有目录内，`policyCatalog.filePath` 使用其绝对路径，`catalogRef` 与文件及绑定一致。可设置 `policyCatalog`、`models`、`sourceIngestionBindings`、`projectBindings`、`governancePreparationBindings`、`retrievalQuality`、`documentConversion` 和补充的 `database.secretFileRefs`。模型、MinerU、嵌入服务与所需凭据由部署方提供。只在该私有目录保存配置和秘密，禁止放入批次证据。
3. 在无在途业务时向环境进程发送 `kill -HUP <输出的 pid>`。预检通过后 API 和 Worker 在原库、原地址重启，收到 `activeConfig` 后核对工程数量和可用性。重载失败时先核对配置和原服务，未就绪的步骤记 BLOCKED。
   - 运维核对 `projectBindings` 包含本次工程及其流程、清洗、识别和评估策略。资料理解与治理准备单独启用时，仍需配置完整运行绑定。真实业务模型验收使用 MiniMax 中国端点 `https://api.minimax.cn/v1` 的 `DeepSeek-Flash`。
   - 项目管理员核对本工程已发布的工序模型、评估配置和指标，确认编制策略可用，再编制并确认工程规则。核对机理与检索索引就绪，完成工程资料清洗准备并绑定到单元，重新预检。缺少发布时记录具体缺项，不借用其他工程的发布引用。
4. 用户按[任务卡](任务卡.md)分三段切换账号执行，逐次记录求助。调试组与留出组分开，输入不夹带预期标签。以真实发布、运行和决定为准，缺少预警等前置事实就登记阻塞。
5. 用有权读取本工程的当前会话取证。通过私密输入设置环境变量 `RISKFLOW_SESSION_COOKIE`（Cookie 请求头的值），`RISKFLOW_CA` 指向本次输出的 `tlsCaPath`。禁止把会话值写入命令历史、截图或记录。工程、风险记录标识和版本均取本批回执。有多次评估时追加 `--assessment "$ASSESSMENT"`，值为链边上的评估标识和版本，以 `@` 连接。

```sh
node scripts/acceptance/guangbai/collect-trace.mjs --batch "$BATCH" --project "$PROJECT" --record "$RECORD" --version "$VERSION"
unset RISKFLOW_SESSION_COOKIE
node scripts/acceptance/guangbai/check-record.mjs --batch "$BATCH"
```

6. 追溯导出只说明脚本读取到的事实，缺失段仍需逐项核对。将[必需项](必需项与步骤映射.md)对到本批回执。逐边核对并离线重放，最终由用户本人签核。在批次矩阵副本的核验结论列注明本人核验，独立核验人及日期列留空。按[判定表结构](判定表结构.json)填写 `results.json` 后重跑记录检查。只有 17 项全部 PASS 才可建议通过。FAIL、BLOCKED 和未执行均保留在分母。
7. 中途暂停须保持环境进程存活。核验和证据留存结束后才可退出。退出会清理临时 PostgreSQL 容器、业务工件和凭据，批次目录只保留记录。意外停机导致库丢失时，在原批次登记阻塞，不得把新库结果拼入原批次。

## 批次目录

在 `artifacts/acceptance-<日期>/` 下保存记录正文 `README.md`、`results.json`、`host.json`、`environment.json`、任务卡和两份 CSV 副本、`evidence/`、`logs/` 与 `引导缺口清单.md`。判定表中 `host` 引用宿主文件，`executors` 填写实际人员代号，单人验收时仅填一个代号，`verifier` 填同一代号，`signedAt` 写带时区的签核时间。受限材料和现场证据按[证据目录约定](证据目录约定.md)保存。
