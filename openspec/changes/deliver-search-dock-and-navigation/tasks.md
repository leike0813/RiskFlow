## 1. 契约和角色策略

- [ ] 1.1 实施 IP-01：闭合搜索／待办及来源 strict DTO、精确引用、游标和结果；运行 `pnpm exec vitest run packages/contracts/test`（C-01）。
- [ ] 1.2 实施 IP-01：策略 v5 仅加搜索分支，保留历史与来源权限；运行 `pnpm exec vitest run packages/core/test/access.test.ts packages/adapters/test/auth/local-identity-project-authorization.test.ts`（C-01）。

## 2. 所属来源有界读取

- [ ] 2.1 实施 IP-02：五类所属搜索的 SQL 可见性、真实字段、精确历史和 keyset；运行施工图 C-02 及 `pnpm exec vitest run packages/adapters/test/review-audit/postgres-review-queue-read.test.ts packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts`。
- [ ] 2.2 实施 IP-02：复核／预警／命令三来源真实未决、独立资格与精确提案；运行施工图 C-03，核对非 pending、已确认、已取消不收录。
- [ ] 2.3 实施 IP-02：正式建议所属候选页与成功决定缺省判据、可选关联当前授权、旧复核队列 SQL 分页；运行施工图 C-03，证明空但可续页和技术故障不伪装未决。

## 3. 组合用例与正式出口

- [ ] 3.1 实施 IP-03：两用例来源组合、UTF-8／微秒全序、原位置 retry、无业务副作用；运行 `pnpm exec vitest run packages/core/test/search-dock.test.ts`（C-04）。
- [ ] 3.2 实施 IP-03：唯一 HTTP／OpenAPI、部署和浏览器宿主、Web 共享解码同版接线；运行施工图 C-04，缺端口及非法输入明确失败。

## 4. 搜索与待办界面

- [ ] 4.1 实施 IP-04：顶栏关键词／类型搜索、取消与输入法、实际续页和当前上下文；运行施工图 C-04 及 C-05 的 `search-dock.spec.ts`。
- [ ] 4.2 实施 IP-04：独立双页签、四来源及本页口径、原队列 section 历史筛选／多选／逐项命令；运行施工图 C-04 及 C-05，证明无 Agent 权仍可处理复核。

## 5. 共享助手和精确复核

- [ ] 5.1 实施 IP-05：唯一 Provider／共享四段正文／行动候选校验实际续页／精确提案确认；运行施工图 C-04 及 C-05，终态／隐藏／切工程停止并清理旧请求。
- [ ] 5.2 实施 IP-05：统一五类复核与识别六决定、上游修正、校准逐项查看而整体决定；移除重复识别正文，运行 C-03 及 C-05 的识别／Agent 用例。

## 6. 全屏覆盖层与入口原子切换

- [ ] 6.1 实施 IP-06：精确 URL 覆盖层／刷新直达、错误不关闭、背景和焦点、确认顶层优先及注销清理；运行施工图 C-04 及 C-05，取消零命令且不误退出复核。
- [ ] 6.2 实施 IP-06：同版切六导航、管理用户菜单、旧复核完整模板与全部内部链接；运行 C-04/C-05，证明 audit／trace／runs 不被根解析吞掉，原历史／本域授权／命令保留。

## 7. 组合证据与交接

- [ ] 7.1 实施 IP-07：真实 PG／C04／C41／HTTPS Cookie 与生产构建组合 smoke；执行 C-05 和 C-08，观察五类精确穿透、四来源实际未决、撤权及原命令入库／幂等，不以静态截图代替。
- [ ] 7.2 实施 IP-07：完成 C-06 六个原生缩放组合、键盘／焦点／局部滚动，以及 C-08 固定规模200次性能采样；证据仅写本 change，未运行环境明确失败或阻塞。
- [ ] 7.3 实施 IP-07：更新入口与 UI 路线实际状态，运行 C-01～C-04 受影响回归及 C-07 工程／strict 检查；全部 Requirement／Scenario／IP 证据闭合后交验收角色，Implementation 不提前创建 verification，不提交或部署。
