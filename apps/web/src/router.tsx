import { createHashHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { Shell } from "./app/Shell";
import { HomePage } from "./pages/Home";
import { DashboardPage } from "./pages/Dashboard";
import { ClientsPage } from "./pages/Clients";
import { ClientDetailPage } from "./pages/ClientDetail";
import { EngagementsPage } from "./pages/Engagements";
import { AuditFilePage } from "./pages/AuditFile";
import { GstPage } from "./pages/Gst";
import { ApprovalsPage } from "./pages/Approvals";
import { IntegrationsPage } from "./pages/Integrations";
import { ZohoBooksPage } from "./pages/zoho/ZohoBooksPage";
import { DesignSystemPage } from "./pages/DesignSystem";
import { PlannedModulePage } from "./pages/PlannedModule";
import { NotFoundPage } from "./pages/NotFound";

const tabSearch = (s: Record<string, unknown>) => ({ tab: typeof s.tab === "string" ? s.tab : undefined });

const root = createRootRoute({ component: Shell, notFoundComponent: NotFoundPage });
const routes = [
  createRoute({ getParentRoute: () => root, path: "/", component: HomePage }),
  createRoute({ getParentRoute: () => root, path: "/dashboard", component: DashboardPage }),
  createRoute({ getParentRoute: () => root, path: "/clients", component: ClientsPage }),
  createRoute({ getParentRoute: () => root, path: "/clients/$clientId", component: ClientDetailPage, validateSearch: tabSearch }),
  createRoute({ getParentRoute: () => root, path: "/work", component: EngagementsPage }),
  createRoute({ getParentRoute: () => root, path: "/engagements/$engagementId", component: AuditFilePage, validateSearch: tabSearch }),
  createRoute({ getParentRoute: () => root, path: "/gst", component: GstPage }),
  createRoute({ getParentRoute: () => root, path: "/approvals", component: ApprovalsPage }),
  createRoute({ getParentRoute: () => root, path: "/integrations", component: IntegrationsPage }),
  createRoute({ getParentRoute: () => root, path: "/integrations/zoho-books", component: ZohoBooksPage }),
  createRoute({ getParentRoute: () => root, path: "/design-system", component: DesignSystemPage }),
  createRoute({ getParentRoute: () => root, path: "/m/$module", component: PlannedModulePage }),
];

// Hash history: the build runs from any static host (GitHub Pages, a file share) without server rewrites.
export const router = createRouter({ routeTree: root.addChildren(routes), history: createHashHistory(), defaultPreload: "intent", scrollRestoration: true });
