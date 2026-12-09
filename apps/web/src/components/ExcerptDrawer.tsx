import {
  EvidenceAccessBody,
  EvidenceDrawerShell,
  useEvidenceAccess,
  type EvidenceTarget,
} from "./EvidenceDrawer";

export interface ExcerptDrawerPropsV1 {
  readonly open: boolean;
  readonly target: EvidenceTarget | null;
  readonly onClose: () => void;
  /** 抽屉标题：缺省按依据定位呈现。 */
  readonly title?: string | undefined;
}

/**
 * 依据抽屉：识别读面在侧滑中查看依据定位，不离开当前清单。
 *
 * 它与既有证据抽屉共用同一读取路径与同一三态（定位摘要 / 固定脱敏 / 失败），
 * 任何授权状态下都不呈现段正文原文，也不发起替代取数。
 */
export function ExcerptDrawer({ open, target, onClose, title }: ExcerptDrawerPropsV1) {
  const state = useEvidenceAccess(open ? target : null);
  if (!open || target === null) return null;
  return (
    <EvidenceDrawerShell
      title={title ?? "依据定位"}
      marker="excerpt"
      closeLabel="关闭依据抽屉"
      onClose={onClose}
    >
      <EvidenceAccessBody target={target} state={state} onClose={onClose} />
    </EvidenceDrawerShell>
  );
}
