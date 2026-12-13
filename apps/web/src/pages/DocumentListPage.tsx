import { useSearchParams } from "react-router-dom";
import DocumentWorkspace from "./DocumentWorkspace.js";
import MonitoringDetailPage from "./MonitoringDetailPage.js";
import IngestionPage from "./project/IngestionPage.js";

export default function DocumentListPage() {
  const [query] = useSearchParams();
  switch (query.get("tab")) {
    case "monitoring":
      return <MonitoringDetailPage />;
    case "ingestion":
      return <IngestionPage />;
    default:
      return <DocumentWorkspace />;
  }
}
