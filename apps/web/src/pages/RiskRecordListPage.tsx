import ScopedIdentificationPage from "./identification/ScopedIdentificationPage";
import "./RiskRecordListPage.css";

/**
 * 范围化识别读面的承载。
 *
 * 既有规范地址与下游目录保持不变：这里只把读面换成按当前范围阅读的组件。
 */
export default function RiskRecordListPage() {
  return <ScopedIdentificationPage />;
}
