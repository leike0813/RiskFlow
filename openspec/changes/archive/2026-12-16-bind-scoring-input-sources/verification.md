# 按冻结评分工件核验自动评估的资料来源

合成样本，待甲方复核，助手代办。

IP-01 下穿盾体扩径运行 5d41723b 的 c7a76bf1 和 821ba414 均在模型调用前报 AGENT_AUTHORIZATION_DENIED。评分冻结工件有十项资料授权，启动任务只有九项，缺第 67 行所在资料。改用该工件清单申请现有任务权限，不变更任何账号授权。

IP-02 同一已入库装配风险另起 40bbc05d，仍指定九份启动资料。只读断言两次原失败分别缺一项，efaad7e9 已覆盖十项并完成。模型按第 67 行给出地层证据不足。管理员退回 aaa04e54 补证，决定 603bebba。未以缺证据判断定级。未在副本撤销真实账号权限。

执行 vitest run scripts/deployment/{assessment-composition,response-model-step,entrypoints}.test.mjs，三个文件共 202 项通过。
