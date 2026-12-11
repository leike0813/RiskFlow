# Tasks

## 1. 评估单元分区

- [ ] 1.1 IP-01 新增空间单元清单（`02-工程资料与监测/评估单元/空间单元清单.json`）
  - 验证：`python3 -c "import json;d=json.load(open('references/acceptance/芳白城际广白区间-v3/02-工程资料与监测/评估单元/空间单元清单.json',encoding='utf-8'));print(len(d['units']))"`
- [ ] 1.2 IP-02 新增工程侧工序清单（`02-工程资料与监测/评估单元/工程侧工序清单.json`）
  - 验证：同 1.1 方式读取并打印工序数
- [ ] 1.3 IP-03 新增工序与泛化工序绑定，引用真实 `nodeId`（`02-工程资料与监测/评估单元/工序与泛化工序绑定.json`）
  - 验证：`python3 -c "import json;m=json.load(open('references/acceptance/芳白城际广白区间-v3/03-知识与评估规则/knowledge/process-model.json',encoding='utf-8'));print({n['nodeId'] for n in m['nodes']})"`
- [ ] 1.4 IP-04 新增评估单元清单，含缺资料单元与已具备条件单元（`02-工程资料与监测/评估单元/评估单元清单.json`）
  - 验证：同 1.1 方式读取并打印单元数与就绪状态
- [ ] 1.5 IP-05 新增分区说明（`02-工程资料与监测/评估单元/README.md`）
  - 验证：由 2.3 的 `检查交付.py` 覆盖 Markdown 相对链接

## 2. 清单登记与自校验

- [ ] 2.1 IP-06 新增扩充说明（`扩充说明.md`）：扩充对象、标识对应、仍无对应物
  - 验证：由 2.3 覆盖
- [ ] 2.2 IP-07 `manifest.json` 的 `files` 登记全部新增文件
  - 验证：由 2.3 的 `containers()` 断言覆盖
- [ ] 2.3 IP-08 `检查交付.py` 新增单元与绑定断言，并跑通全量自校验
  - 验证：`pnpm build && python3 references/acceptance/芳白城际广白区间-v3/检查交付.py --repo .`

## 3. 交付记录

- [ ] 3.1 实际执行后按 `openspec instructions delivery --change 01-extend-guangbai-case-package --json` 创建 `delivery.md`，记录成果、验证与 PASS／FAIL／BLOCKED 结论
  - 规划阶段保持未创建。
