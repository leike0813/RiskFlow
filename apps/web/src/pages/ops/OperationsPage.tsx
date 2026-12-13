import { SectionTabs } from "../../components/SectionTabs.js";
import { OPS_TABS } from "./opsShared.js";
import { pages } from "../../app/pageAddressTable.js";

export default function OperationsPage() {
  const page = pages.F8;
  return (
    <div className="page">
      <h1 className="page-title">{page.title}</h1>
      <SectionTabs items={OPS_TABS} />
    </div>
  );
}
