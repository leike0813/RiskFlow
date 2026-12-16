import { AppStateProvider, useAppState } from "./app/AppStateContext";
import { AssessmentPage } from "./pages/AssessmentPage";
import { DecisionQueuePage } from "./pages/DecisionQueuePage";
import { IdentificationPage } from "./pages/IdentificationPage";
import { MaterialsMonitoringPage } from "./pages/MaterialsMonitoringPage";
import { OverviewBoardPage } from "./pages/OverviewBoardPage";
import { QualityPage } from "./pages/QualityPage";
import { ResponseWarningPage } from "./pages/ResponseWarningPage";
import { TracePage } from "./pages/TracePage";
import { AppShell } from "./shell/AppShell";

function PageRouter() {
  const { routeId } = useAppState();
  switch (routeId) {
    case "overview":
      return <OverviewBoardPage />;
    case "materials":
      return <MaterialsMonitoringPage />;
    case "identification":
      return <IdentificationPage />;
    case "assessment":
      return <AssessmentPage />;
    case "response":
      return <ResponseWarningPage />;
    case "decisions":
      return <DecisionQueuePage />;
    case "trace":
      return <TracePage />;
    case "quality":
      return <QualityPage />;
  }
}

export function App() {
  return (
    <AppStateProvider>
      <AppShell>
        <PageRouter />
      </AppShell>
    </AppStateProvider>
  );
}
