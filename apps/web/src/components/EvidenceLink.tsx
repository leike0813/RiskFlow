import { Icon } from "./icons";
import { useEvidence, type EvidenceTarget } from "./EvidenceDrawer";
import "./EvidenceLink.css";

/** 证据引用入口：文档图标 + 等宽资料段标识 + 名称，点击打开证据抽屉 */
export function EvidenceLink({
  segmentId,
  name,
  sourceVersionRef,
  referencedBy,
  onOpen,
}: {
  segmentId: string;
  name?: string;
  /** 提供后经真实 evidence-access 查询呈现定位；缺省为旧静态原型路径（C33–C35 域）。 */
  sourceVersionRef?: EvidenceTarget["sourceVersionRef"];
  referencedBy?: string;
  /**
   * 宿主自带依据抽屉时由宿主承载打开动作（如识别读面的侧滑依据抽屉）；
   * 缺省走全局证据抽屉。两条路径共用同一读取与脱敏两态。
   */
  onOpen?: (target: EvidenceTarget) => void;
}) {
  const { openEvidence } = useEvidence();
  return (
    <button
      type="button"
      className="evidence-link"
      data-evidence-link="true"
      onClick={() => {
        const target: EvidenceTarget = {
          segmentId,
          ...(name === undefined ? {} : { name }),
          ...(sourceVersionRef === undefined ? {} : { sourceVersionRef }),
          ...(referencedBy === undefined ? {} : { referencedBy }),
        };
        if (onOpen !== undefined) {
          onOpen(target);
          return;
        }
        openEvidence(target);
      }}
      title="查看证据定位"
    >
      <Icon name="doc" size={14} />
      <span className="evidence-link-name">{name ?? "查看资料证据"}</span>
    </button>
  );
}
