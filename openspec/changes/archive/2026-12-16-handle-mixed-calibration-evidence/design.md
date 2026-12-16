## Context

隔离验收触发运行漂移。

## Decisions

IP-01 在 scripts/deployment/composition/assessment.mjs 落实以下行为。只有带 sourceVersion 的证据参与资料版本授权，沿用原清单、来源授权及证据校验。

IP-02 扩展 scripts/deployment/assessment-composition.test.mjs 原有场景，并在副本复核。

## Risks

保留原始失败与既有权限边界，未成立的决定不得当作通过。
