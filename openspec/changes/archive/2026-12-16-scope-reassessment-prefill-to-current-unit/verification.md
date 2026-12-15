# 重评表单核验

基线 fe6a2d2c。合成样本，待甲方复核。在独立 HTTPS、Chromium、生产构建、Cookie 会话与正式 PostgreSQL 迁移 000080 上核对。没有更新广白在线实例。

## 复现及结果

1. 修复前在现有演练单元带精确风险进入重评，浏览器捕获的记录目录请求缺少单元。补上单元后，已有初评能预填，历史变化请求仍返回 404。单条记录解释沿冻结准备的空间与来源读取入口，历史查询漏掉了这组依据。
2. 记录目录、前驱正文和历史沿用当前单元。历史入口只合并本页已获准准备的区段和来源，沿用单条解释的授权逻辑。旧版无落位记录仍按已有读面判定。未改变角色、可见范围、业务提交或冻结规则。
3. 浏览器读取实际前驱，核对单元、风险与已选版本，打开历史返回 200。指定不存在的前驱版本，读取被拒，页面提示重选且不能启动。另核操作员权限和矩阵来源失败。未执行重评写入，广白 S05 仍缺同工况输入。

## 验证命令

- `node_modules/.bin/tsc -p apps/web --noEmit` 使用独立构建信息文件，`node_modules/.bin/vite build apps/web` 输出到独立目录。类型和构建通过，构建仍提示部分资源大于 500 kB。
- `node_modules/.bin/vitest run apps/web/test/assessment-scope.test.tsx` 共 25 项通过。
- `NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/tsc -b packages/adapters` 通过。默认 Node 堆约 4 GiB 时编译内存不足，未改项目配置。
- `node_modules/.bin/vitest run packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts` 共 56 项通过。单跑历史用例依赖前序用例登记第 2 版监测序列，单独创建第 3 版报 STALE_VERSION。保留完整套件结果。
- `node_modules/.bin/playwright test -c playwright.config.ts --project=chromium --retries=0 assessment-warning-response.spec.ts -g '重评按当前单元|矩阵来源请求失败|操作员在评估域看不到'` 三项通过。
- 五个文件 Prettier、git diff --check 与 OpenSpec 严格校验通过。没有活动下游 change 引用本次新增条款。

本次只验证预填和不可读时的提交边界。原重评向导还依赖旧风险的空间修订与旧启动命令，保留其失败。未跑全量浏览器回归，未将独立测试计入广白判定。
