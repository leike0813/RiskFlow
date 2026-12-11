# 施工图

## 基线

- 固定 base commit：`13685b2df3ea213d064ca39a4059867699f50a68`
- 工作树状态：含 `.scratch/simplify-risk-workflow/` 下 54 项未提交改动（探索工件，不属本 change 实施范围）与本轮新建的 `openspec/changes/01…07` 目录。
- 本 change 声明 `skip_specs: true`，没有规格级行为变化，因此施工图按 design 的 D-ID 映射，不虚构 Requirement／Scenario。

## IP 清单

| IP-ID | 实现动作 | 影响文件 | 现有符号 | 完成依据 | 验证命令 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 新增空间单元清单：标识、名称、里程范围、地层说明、自由文本定义 | `02-工程资料与监测/评估单元/空间单元清单.json`（新增） | 参考 `02-工程资料与监测/GB-LINE/主线说明.md` 的断面与地层口径 | 清单可解析，字段齐备，至少三个空间单元 | `python3 -c "import json;d=json.load(open('references/acceptance/芳白城际广白区间-v3/02-工程资料与监测/评估单元/空间单元清单.json',encoding='utf-8'));print(len(d['units']))"` |
| IP-02 | 新增工程侧工序清单：标识与自由名称 | `02-工程资料与监测/评估单元/工程侧工序清单.json`（新增） | — | 清单可解析，工序名称按工程层面录入 | 同上方式读取 `工程侧工序清单.json` |
| IP-03 | 新增工序与泛化工序绑定，多对多，带版本与审计字段 | `02-工程资料与监测/评估单元/工序与泛化工序绑定.json`（新增） | `03-知识与评估规则/knowledge/process-model.json` 的 `nodes[].nodeId` | 每个绑定的 `nodeId` 都能在工序模型里找到；存在未绑定工序且标注不阻塞 | `python3 -c "import json;m=json.load(open('references/acceptance/芳白城际广白区间-v3/03-知识与评估规则/knowledge/process-model.json',encoding='utf-8'));print({n['nodeId'] for n in m['nodes']})"` |
| IP-04 | 新增评估单元清单：空间引用 + 工序引用，含资料就绪、机理就绪与缺项说明 | `02-工程资料与监测/评估单元/评估单元清单.json`（新增） | — | 至少一个缺资料单元与一个已具备条件单元并存 | 同上方式读取 `评估单元清单.json` |
| IP-05 | 新增分区说明，写明单元不设版本、日期口径与未绑定口径 | `02-工程资料与监测/评估单元/README.md`（新增） | 参考 `04-验收用例与取证/README.md` 的拟真声明写法 | 相对链接全部有效 | 由 IP-08 的 `检查交付.py` 覆盖（`containers()` 校验 Markdown 相对链接） |
| IP-06 | 扩充说明：扩充对象、标识对应、仍无对应物 | `扩充说明.md`（新增） | 走查件 `.scratch/simplify-risk-workflow/walkthrough-04/data.js` 的标识体系 | 走查件与案例包的标识逐项对应，公共机理等无对应物项如实登记 | 由 IP-08 覆盖 |
| IP-07 | `manifest.json` 的 `files` 登记全部新增文件 | `manifest.json`（修改） | `manifest.json` 的 `files` 数组 | 清单与实际文件集合一致 | 由 IP-08 的 `containers()` 断言覆盖 |
| IP-08 | `检查交付.py` 新增单元与绑定断言，并跑通全量自校验 | `检查交付.py`（修改） | 函数 `cases()`、`containers()`、`check_materials()`、`verify()` | 全量自校验通过 | `pnpm build && python3 references/acceptance/芳白城际广白区间-v3/检查交付.py --repo .` |

## 实施顺序

```mermaid
flowchart TD
  IP01[IP-01 空间单元清单] --> IP04[IP-04 评估单元清单]
  IP02[IP-02 工程侧工序清单] --> IP03[IP-03 工序绑定]
  IP02 --> IP04
  IP03 --> IP04
  IP04 --> IP05[IP-05 分区说明]
  IP04 --> IP06[IP-06 扩充说明]
  IP05 --> IP07[IP-07 manifest 登记]
  IP06 --> IP07
  IP07 --> IP08[IP-08 自校验断言与全量通过]
```

## 约束

- 不改 `03-知识与评估规则/**`：`编制配置.py` 与 `验证契约.mjs` 的字节级复现与生产契约断言依赖它们。
- 不改 `02-工程资料与监测/GB-LINE/**`：`check_materials()` 的监测计数与时点裁剪断言依赖它们。
- 不改 `04-验收用例与取证/**` 的结构与编号（D-09）。
- 不新增指标、不新增机理、不预置运行产物（D-03、D-04、D-05）。
