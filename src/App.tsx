import {
  useState,
  useEffect,
  useCallback,
  lazy,
  Suspense,
  type ComponentType,
} from "react";
import { createPortal } from "react-dom";
import { ThemeProvider, useTheme } from "./ThemeContext";
import { api } from "./api";
import { hasActiveBatch, useHasActiveBatch } from "./utils/batchTracker";
import { Toaster } from "./components/ui/toast";
import {
  Sun,
  Moon,
  Smartphone,
  Package,
  Trash2,
  RefreshCw,
  LogOut,
  List,
  UserCheck,
  HelpCircle,
  Home as HomeIcon,
  Terminal,
  History as HistoryIcon,
  ChevronDown,
  ChevronUp,
  LifeBuoy,
  Wrench,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  ListFilter,
  Bug,
  LayoutGrid,
  X,
  Loader2,
  type LucideProps,
} from "lucide-react";
import { Button } from "./components/ui/button";
import Login from "./components/Login";
import FeedbackModal from "./components/FeedbackModal";
import ReleaseNotesButton from "./components/ReleaseNotesButton";
import SystemTour from "./components/SystemTour";

// Lazy-loaded tool modules for optimal initial bundle (< 500 kB)
const Home = lazy(() => import("./tools/Home/Home"));
const Checker = lazy(() => import("./tools/Checker"));
const Deleter = lazy(() => import("./tools/Deleter"));
const ApkFinder = lazy(() => import("./tools/ApkFinder"));
const Forcer = lazy(() => import("./tools/Forcer"));
const Fetcher = lazy(() => import("./tools/Fetcher"));
const Cloner = lazy(() => import("./tools/Cloner"));
const HistoryTool = lazy(() => import("./tools/History"));
const Incidents = lazy(() => import("./tools/Incidents"));
const IncidentsListTool = lazy(() =>
  import("./tools/Incidents/IncidentsListTool").then((m) => ({
    default: m.IncidentsListTool,
  })),
);
const BugsHub = lazy(() => import("./tools/Bugs/index"));
const BugListTool = lazy(() =>
  import("./tools/Bugs/BugListTool").then((m) => ({
    default: m.BugListTool,
  })),
);

export type ActiveTab =
  | "home"
  | "checker"
  | "deleter"
  | "apk"
  | "forcer"
  | "fetcher"
  | "cloner"
  | "history"
  | "incidents"
  | "incidents_list"
  | "bugs_hub"
  | "bugs_list";

type IconComponent = ComponentType<LucideProps>;

const VALID_TABS: readonly ActiveTab[] = [
  "home",
  "checker",
  "deleter",
  "apk",
  "forcer",
  "fetcher",
  "cloner",
  "history",
  "incidents",
  "incidents_list",
  "bugs_hub",
  "bugs_list",
];

const ROOT_ONLY_TABS: readonly ActiveTab[] = [
  "incidents",
  "incidents_list",
  "bugs_hub",
  "bugs_list",
];

function readTabFromHash(isRootUser: boolean): ActiveTab {
  const raw = window.location.hash.replace(/^#\/?/, "").trim();
  if ((VALID_TABS as readonly string[]).includes(raw)) {
    const tab = raw as ActiveTab;
    if (!isRootUser && ROOT_ONLY_TABS.includes(tab)) {
      return "home";
    }
    return tab;
  }
  return "home";
}

// Mobile Header component (shown only below md breakpoint — AGENTS.md Rule 4)
const MobileHeader = ({
  username,
  onLogout,
  onStartTour,
}: {
  username: string | null;
  onLogout: () => void;
  onStartTour: () => void;
}) => {
  const { theme, toggleTheme } = useTheme();
  return (
    <header className="flex justify-between items-center mb-6 pb-4 border-b border-border/40 gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shrink-0">
          <Terminal size={16} className="text-primary-foreground" />
        </div>
        <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-foreground whitespace-nowrap font-mono">
          MDM Hub - Tools
        </h1>
      </div>

      <div
        className="flex items-center gap-1 shrink-0"
        data-tour="header-controls"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onStartTour}
          title="Iniciar Tour"
          aria-label="Iniciar tour guiado"
          className="text-muted-foreground hover:text-foreground rounded-lg cursor-pointer h-9 w-9"
        >
          <HelpCircle size={16} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          title="Alternar Tema"
          aria-label={
            theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"
          }
          className="text-muted-foreground hover:text-foreground rounded-lg cursor-pointer h-9 w-9"
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </Button>
        {username && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onLogout}
            title="Sair"
            aria-label="Encerrar sessão"
            className="text-muted-foreground hover:text-destructive rounded-lg cursor-pointer h-9 w-9"
          >
            <LogOut size={16} />
          </Button>
        )}
      </div>
    </header>
  );
};

// Sidebar navigation item button
const SubNavButton = ({
  label,
  icon: Icon,
  isActive,
  onClick,
  isCollapsed = false,
  "data-tour": dataTour,
}: {
  label: string;
  icon: IconComponent;
  isActive: boolean;
  onClick: () => void;
  isCollapsed?: boolean;
  "data-tour"?: string;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-current={isActive ? "page" : undefined}
    aria-label={label}
    title={isCollapsed ? label : undefined}
    data-tour={dataTour}
    className={`
      w-full flex items-center transition-all duration-150 cursor-pointer rounded-lg font-medium text-sm
      focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
      ${isCollapsed ? "justify-center p-3" : "gap-3 px-3.5 py-2.5"}
      ${
        isActive
          ? "bg-primary/10 text-primary font-semibold shadow-xs"
          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
      }
    `}
  >
    {!isCollapsed && (
      <span
        className={`w-2 h-2 rounded-full shrink-0 transition-all duration-200 ${
          isActive ? "bg-primary scale-100" : "bg-transparent scale-0"
        }`}
      />
    )}
    <Icon
      size={17}
      aria-hidden="true"
      className={`shrink-0 ${isActive ? "text-primary" : "text-muted-foreground/70"}`}
    />
    {!isCollapsed && <span className="whitespace-nowrap text-sm">{label}</span>}
  </button>
);

// Accordion group for sidebar sections
const AccordionGroup = ({
  title,
  icon: Icon,
  badge,
  isRootBadge = false,
  defaultOpen = true,
  isCollapsed = false,
  children,
}: {
  title: string;
  icon: IconComponent;
  badge?: string;
  isRootBadge?: boolean;
  defaultOpen?: boolean;
  isCollapsed?: boolean;
  children: React.ReactNode;
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  if (isCollapsed) {
    return <div className="space-y-1 py-1">{children}</div>;
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-[11px] font-bold uppercase tracking-wider text-muted-foreground/70 hover:text-foreground hover:bg-accent/40 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <Icon
            size={14}
            aria-hidden="true"
            className="text-primary/70 shrink-0"
          />
          <span className="whitespace-nowrap">{title}</span>
          {badge && (
            <span
              className={`text-[9px] font-bold px-1.5 py-px rounded uppercase shrink-0 ${
                isRootBadge
                  ? "bg-primary/15 text-primary border border-primary/20"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {badge}
            </span>
          )}
        </div>
        {isOpen ? (
          <ChevronUp
            size={14}
            aria-hidden="true"
            className="text-muted-foreground/50 shrink-0 ml-1"
          />
        ) : (
          <ChevronDown
            size={14}
            aria-hidden="true"
            className="text-muted-foreground/50 shrink-0 ml-1"
          />
        )}
      </button>

      {isOpen && (
        <div className="space-y-0.5 pl-1 animate-in fade-in duration-200">
          {children}
        </div>
      )}
    </div>
  );
};

// Mobile floating tab bar button (AGENTS.md Rule 1 — icon-only below md with aria-label & >= 44px touch target)
const MobileTabButton = ({
  label,
  icon: Icon,
  isActive,
  onClick,
}: {
  label: string;
  icon: IconComponent;
  isActive: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-current={isActive ? "page" : undefined}
    aria-label={label}
    className={`
      flex items-center justify-center transition-all duration-200 shrink-0 cursor-pointer
      focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
      mobile-bottom-nav-btn min-h-[44px] min-w-[44px] p-2.5 rounded-xl
      ${
        isActive
          ? "bg-primary text-primary-foreground shadow-sm shadow-primary/30 scale-[1.05]"
          : "text-muted-foreground/80 hover:bg-accent hover:text-foreground"
      }
    `}
  >
    <Icon
      size={18}
      aria-hidden="true"
      className={
        isActive ? "text-primary-foreground" : "text-muted-foreground/80"
      }
    />
    <span className="hidden md:inline ml-2 text-sm">{label}</span>
  </button>
);

const ToolLoadingFallback = () => (
  <div
    role="status"
    aria-live="polite"
    className="flex items-center justify-center py-20 text-muted-foreground gap-2.5 text-xs font-mono"
  >
    <Loader2 size={16} className="animate-spin text-primary" />
    <span>Carregando módulo...</span>
  </div>
);

// Main authenticated application
const MainApp = ({
  username,
  onLogout,
}: {
  username: string | null;
  onLogout: () => void;
}) => {
  const restrictions = api.getRestrictions();
  const isRootUser = restrictions.isRoot;

  const [activeTab, setActiveTabState] = useState<ActiveTab>(() =>
    readTabFromHash(isRootUser),
  );
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem("mdm_sidebar_collapsed") === "true";
  });

  const isBatchRunning = useHasActiveBatch();
  const { theme, toggleTheme } = useTheme();

  const navigateToTab = useCallback(
    (nextTab: ActiveTab, bypassBatchConfirm = false) => {
      const targetTab =
        !isRootUser && ROOT_ONLY_TABS.includes(nextTab) ? "home" : nextTab;

      setActiveTabState((current) => {
        if (current === targetTab) return current;
        if (!bypassBatchConfirm && hasActiveBatch()) {
          const proceed = window.confirm(
            "Há uma operação em lote em andamento. Trocar de ferramenta interromperá o processamento atual. Deseja sair mesmo assim?",
          );
          if (!proceed) return current;
        }
        const nextHash = `#/${targetTab}`;
        if (window.location.hash !== nextHash) {
          window.history.pushState(null, "", nextHash);
        }
        return targetTab;
      });
      setIsMobileMenuOpen(false);
    },
    [isRootUser],
  );

  // Sync URL hash changes (Back/Forward buttons)
  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState(null, "", `#/${activeTab}`);
    }
    const handleHashChange = () => {
      const fromUrl = readTabFromHash(isRootUser);
      setActiveTabState(fromUrl);
    };
    window.addEventListener("hashchange", handleHashChange);
    window.addEventListener("popstate", handleHashChange);
    return () => {
      window.removeEventListener("hashchange", handleHashChange);
      window.removeEventListener("popstate", handleHashChange);
    };
  }, [activeTab, isRootUser]);

  // Warn before browser reload/close during active batch operation
  useEffect(() => {
    if (!isBatchRunning) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isBatchRunning]);

  // Global keyboard shortcuts (Alt+1..4 for Root Support modules as announced in Home)
  useEffect(() => {
    if (!isRootUser) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === "1") {
        e.preventDefault();
        navigateToTab("incidents");
      } else if (e.key === "2") {
        e.preventDefault();
        navigateToTab("incidents_list");
      } else if (e.key === "3") {
        e.preventDefault();
        navigateToTab("bugs_hub");
      } else if (e.key === "4") {
        e.preventDefault();
        navigateToTab("bugs_list");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isRootUser, navigateToTab]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isMobileMenuOpen]);

  const toggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("mdm_sidebar_collapsed", String(next));
      return next;
    });
  };

  useEffect(() => {
    if (username) {
      const tourKey = `mdm_tour_completed_${username}`;
      const hasCompletedTour = localStorage.getItem(tourKey);
      if (!hasCompletedTour) {
        const timer = setTimeout(() => {
          setIsTourOpen(true);
        }, 1000);
        return () => clearTimeout(timer);
      }
    }
  }, [username]);

  const handleCloseTour = () => {
    setIsTourOpen(false);
    if (username) {
      localStorage.setItem(`mdm_tour_completed_${username}`, "true");
    }
  };

  const handleStartTour = () => {
    setIsTourOpen(true);
  };

  const safeTab: ActiveTab =
    !isRootUser && ROOT_ONLY_TABS.includes(activeTab) ? "home" : activeTab;

  const userInitial = username ? username.charAt(0).toUpperCase() : "?";

  const isSecondaryMobileTabActive = (
    [
      "forcer",
      "fetcher",
      "cloner",
      "history",
      "incidents",
      "incidents_list",
      "bugs_hub",
      "bugs_list",
    ] as readonly ActiveTab[]
  ).includes(safeTab);

  return (
    <div className="min-h-screen bg-background md:flex">
      {/* Skip link for keyboard accessibility (WCAG 2.4.1) */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[9999] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-primary focus:text-primary-foreground focus:text-xs focus:font-semibold focus:shadow-lg"
      >
        Pular para o conteúdo principal
      </a>

      {/* Desktop Sidebar */}
      <aside
        aria-label="Barra lateral da plataforma"
        className={`hidden md:flex flex-col fixed inset-y-0 left-0 z-30 justify-between transition-all duration-300 sidebar-glow
          ${isSidebarCollapsed ? "w-[68px] p-3" : "w-[280px] p-5"}
        `}
        style={{
          backgroundColor: "var(--color-sidebar)",
          borderRight: "1px solid var(--color-sidebar-border)",
        }}
      >
        <div className="space-y-5">
          {/* Brand and toggle */}
          <div
            className={`flex items-center gap-2.5 py-1 ${isSidebarCollapsed ? "justify-center" : "justify-between"}`}
          >
            {!isSidebarCollapsed && (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shrink-0 shadow-sm">
                  <Terminal size={16} className="text-primary-foreground" />
                </div>
                <div className="min-w-0">
                  <p className="text-base font-bold text-foreground font-mono tracking-tight leading-tight whitespace-nowrap">
                    MDM Hub - Tools
                  </p>
                </div>
              </div>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleSidebar}
              title={isSidebarCollapsed ? "Expandir Menu" : "Recolher Menu"}
              aria-label={
                isSidebarCollapsed
                  ? "Expandir menu lateral"
                  : "Recolher menu lateral"
              }
              className="text-muted-foreground hover:text-foreground rounded-lg cursor-pointer h-8 w-8 shrink-0"
            >
              {isSidebarCollapsed ? (
                <PanelLeftOpen size={16} />
              ) : (
                <PanelLeftClose size={16} />
              )}
            </Button>
          </div>

          {/* Nav links */}
          <nav
            aria-label="Navegação principal"
            data-tour="tab-list"
            className="flex flex-col gap-1 overflow-y-auto max-h-[calc(100vh-180px)] scrollbar-none"
          >
            <SubNavButton
              label="Início"
              icon={HomeIcon}
              isActive={safeTab === "home"}
              onClick={() => navigateToTab("home")}
              isCollapsed={isSidebarCollapsed}
              data-tour="tab-home"
            />

            {isRootUser && (
              <div className={isSidebarCollapsed ? "" : "mt-2"}>
                <AccordionGroup
                  title="Chamados"
                  icon={LifeBuoy}
                  badge="Root"
                  isRootBadge={true}
                  defaultOpen={true}
                  isCollapsed={isSidebarCollapsed}
                >
                  <SubNavButton
                    label="Novo Chamado"
                    icon={PlusCircle}
                    isActive={safeTab === "incidents"}
                    onClick={() => navigateToTab("incidents")}
                    isCollapsed={isSidebarCollapsed}
                    data-tour="tab-incidents"
                  />
                  <SubNavButton
                    label="Lista de Chamados"
                    icon={ListFilter}
                    isActive={safeTab === "incidents_list"}
                    onClick={() => navigateToTab("incidents_list")}
                    isCollapsed={isSidebarCollapsed}
                    data-tour="tab-incidents-list"
                  />
                  <SubNavButton
                    label="Cadastrar Bug"
                    icon={PlusCircle}
                    isActive={safeTab === "bugs_hub"}
                    onClick={() => navigateToTab("bugs_hub")}
                    isCollapsed={isSidebarCollapsed}
                    data-tour="tab-bugs-hub"
                  />
                  <SubNavButton
                    label="Lista de Bugs"
                    icon={Bug}
                    isActive={safeTab === "bugs_list"}
                    onClick={() => navigateToTab("bugs_list")}
                    isCollapsed={isSidebarCollapsed}
                    data-tour="tab-bugs-list"
                  />
                </AccordionGroup>
              </div>
            )}

            <div className={isSidebarCollapsed ? "" : "mt-2"}>
              <AccordionGroup
                title="Automações MDM"
                icon={Wrench}
                defaultOpen={true}
                isCollapsed={isSidebarCollapsed}
              >
                <SubNavButton
                  label="Inspecionar Versões"
                  icon={Smartphone}
                  isActive={safeTab === "checker"}
                  onClick={() => navigateToTab("checker")}
                  isCollapsed={isSidebarCollapsed}
                  data-tour="tab-checker"
                />
                <SubNavButton
                  label="Busca de APKs"
                  icon={Package}
                  isActive={safeTab === "apk"}
                  onClick={() => navigateToTab("apk")}
                  isCollapsed={isSidebarCollapsed}
                  data-tour="tab-apk"
                />
                <SubNavButton
                  label="Deleção em Massa"
                  icon={Trash2}
                  isActive={safeTab === "deleter"}
                  onClick={() => navigateToTab("deleter")}
                  isCollapsed={isSidebarCollapsed}
                  data-tour="tab-deleter"
                />
                <SubNavButton
                  label="Force Data em Massa"
                  icon={RefreshCw}
                  isActive={safeTab === "forcer"}
                  onClick={() => navigateToTab("forcer")}
                  isCollapsed={isSidebarCollapsed}
                  data-tour="tab-forcer"
                />
                <SubNavButton
                  label="Exportador de Terminais"
                  icon={List}
                  isActive={safeTab === "fetcher"}
                  onClick={() => navigateToTab("fetcher")}
                  isCollapsed={isSidebarCollapsed}
                  data-tour="tab-fetcher"
                />
                <SubNavButton
                  label="Clonar Usuário"
                  icon={UserCheck}
                  isActive={safeTab === "cloner"}
                  onClick={() => navigateToTab("cloner")}
                  isCollapsed={isSidebarCollapsed}
                  data-tour="tab-cloner"
                />
                <SubNavButton
                  label="Histórico e Auditoria"
                  icon={HistoryIcon}
                  isActive={safeTab === "history"}
                  onClick={() => navigateToTab("history")}
                  isCollapsed={isSidebarCollapsed}
                  data-tour="tab-history"
                />
              </AccordionGroup>
            </div>
          </nav>
        </div>

        {/* Sidebar footer */}
        <div
          className={`space-y-3 pt-4 border-t border-border/30 ${isSidebarCollapsed ? "flex flex-col items-center gap-1.5" : ""}`}
        >
          {username && !isSidebarCollapsed && (
            <div className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-accent/40 border border-border/30">
              <div className="w-7 h-7 rounded-md bg-primary flex items-center justify-center shrink-0">
                <span className="text-xs font-bold text-primary-foreground font-mono">
                  {userInitial}
                </span>
              </div>
              <span className="font-mono text-sm font-medium text-foreground truncate">
                {username}
              </span>
            </div>
          )}
          {username && isSidebarCollapsed && (
            <div
              className="w-8 h-8 rounded-md bg-primary flex items-center justify-center cursor-default"
              title={username}
            >
              <span className="text-xs font-bold text-primary-foreground font-mono">
                {userInitial}
              </span>
            </div>
          )}

          <div
            className={`flex items-center ${isSidebarCollapsed ? "flex-col gap-1.5" : "gap-1.5"}`}
            data-tour="header-controls"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleStartTour}
              title="Iniciar Tour"
              aria-label="Iniciar tour guiado"
              className="text-muted-foreground hover:text-foreground rounded-lg cursor-pointer h-8 w-8 shrink-0"
            >
              <HelpCircle size={16} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              title="Alternar Tema"
              aria-label={
                theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"
              }
              className="text-muted-foreground hover:text-foreground rounded-lg cursor-pointer h-8 w-8 shrink-0"
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </Button>
            {username && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onLogout}
                title="Sair"
                aria-label="Encerrar sessão"
                className="text-muted-foreground hover:text-destructive rounded-lg cursor-pointer h-8 w-8 shrink-0"
              >
                <LogOut size={16} />
              </Button>
            )}
          </div>
        </div>
      </aside>

      {/* Main content area */}
      <div
        className={`flex-1 transition-all duration-300 ${isSidebarCollapsed ? "md:pl-[68px]" : "md:pl-[280px]"}`}
      >
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 pt-6 pb-32 sm:pt-8 sm:pb-12">
          {/* Mobile header */}
          <div className="md:hidden">
            <MobileHeader
              username={username}
              onLogout={onLogout}
              onStartTour={handleStartTour}
            />
          </div>

          <main
            id="main-content"
            tabIndex={-1}
            className="animate-in fade-in slide-in-from-bottom-2 duration-400 focus:outline-none"
          >
            <Suspense fallback={<ToolLoadingFallback />}>
              {safeTab === "home" && (
                <Home
                  username={username}
                  onNavigate={navigateToTab}
                  onStartTour={handleStartTour}
                  isRootUser={isRootUser}
                />
              )}
              {safeTab === "incidents" && isRootUser && (
                <Incidents onGoToBugsHub={() => navigateToTab("bugs_hub")} />
              )}
              {safeTab === "incidents_list" && isRootUser && (
                <IncidentsListTool />
              )}
              {safeTab === "bugs_hub" && isRootUser && (
                <BugsHub onGoToBugsList={() => navigateToTab("bugs_list")} />
              )}
              {safeTab === "bugs_list" && isRootUser && (
                <BugListTool onGoToNewBug={() => navigateToTab("bugs_hub")} />
              )}
              {safeTab === "checker" && <Checker />}
              {safeTab === "deleter" && <Deleter />}
              {safeTab === "apk" && <ApkFinder />}
              {safeTab === "forcer" && <Forcer />}
              {safeTab === "fetcher" && <Fetcher />}
              {safeTab === "cloner" && <Cloner />}
              {safeTab === "history" && <HistoryTool />}
            </Suspense>
          </main>
        </div>
      </div>

      {/* Mobile bottom nav via React Portal (AGENTS.md Rule 1 — Floating Bottom Bar, 5 ergonomic 44px touch targets + full drawer) */}
      {createPortal(
        <>
          {isMobileMenuOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Menu completo de ferramentas"
              className="fixed inset-0 z-[9998] bg-black/60 backdrop-blur-xs md:hidden animate-in fade-in duration-150"
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <div
                className="fixed bottom-[76px] left-3 right-3 bg-card text-card-foreground border border-border/70 rounded-2xl shadow-2xl p-4 max-h-[70vh] overflow-y-auto space-y-4 animate-in slide-in-from-bottom-4 duration-200"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between pb-2 border-b border-border/40">
                  <span className="text-xs font-bold uppercase tracking-wider text-foreground font-mono">
                    Todas as Ferramentas
                  </span>
                  <button
                    type="button"
                    aria-label="Fechar menu de ferramentas"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>

                {isRootUser && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-primary px-2">
                      Suporte & Incidentes (Root)
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <SubNavButton
                        label="Novo Chamado"
                        icon={PlusCircle}
                        isActive={safeTab === "incidents"}
                        onClick={() => navigateToTab("incidents")}
                      />
                      <SubNavButton
                        label="Lista de Chamados"
                        icon={ListFilter}
                        isActive={safeTab === "incidents_list"}
                        onClick={() => navigateToTab("incidents_list")}
                      />
                      <SubNavButton
                        label="Cadastrar Bug"
                        icon={PlusCircle}
                        isActive={safeTab === "bugs_hub"}
                        onClick={() => navigateToTab("bugs_hub")}
                      />
                      <SubNavButton
                        label="Lista de Bugs"
                        icon={Bug}
                        isActive={safeTab === "bugs_list"}
                        onClick={() => navigateToTab("bugs_list")}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-2">
                    Automações & Auditoria
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <SubNavButton
                      label="Force Data"
                      icon={RefreshCw}
                      isActive={safeTab === "forcer"}
                      onClick={() => navigateToTab("forcer")}
                    />
                    <SubNavButton
                      label="Exportar"
                      icon={List}
                      isActive={safeTab === "fetcher"}
                      onClick={() => navigateToTab("fetcher")}
                    />
                    <SubNavButton
                      label="Clonar Usuário"
                      icon={UserCheck}
                      isActive={safeTab === "cloner"}
                      onClick={() => navigateToTab("cloner")}
                    />
                    <SubNavButton
                      label="Histórico"
                      icon={HistoryIcon}
                      isActive={safeTab === "history"}
                      onClick={() => navigateToTab("history")}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          <nav
            aria-label="Navegação móvel rápida"
            className="mobile-bottom-nav flex gap-1.5 scrollbar-none md:hidden"
          >
            <MobileTabButton
              label="Início"
              icon={HomeIcon}
              isActive={safeTab === "home" && !isMobileMenuOpen}
              onClick={() => navigateToTab("home")}
            />
            <MobileTabButton
              label="Inspecionar Versões"
              icon={Smartphone}
              isActive={safeTab === "checker" && !isMobileMenuOpen}
              onClick={() => navigateToTab("checker")}
            />
            <MobileTabButton
              label="Busca de APKs"
              icon={Package}
              isActive={safeTab === "apk" && !isMobileMenuOpen}
              onClick={() => navigateToTab("apk")}
            />
            <MobileTabButton
              label="Deleção em Massa"
              icon={Trash2}
              isActive={safeTab === "deleter" && !isMobileMenuOpen}
              onClick={() => navigateToTab("deleter")}
            />
            <MobileTabButton
              label="Mais Ferramentas"
              icon={LayoutGrid}
              isActive={isMobileMenuOpen || isSecondaryMobileTabActive}
              onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            />
          </nav>
        </>,
        document.body,
      )}

      <SystemTour
        isOpen={isTourOpen}
        onClose={handleCloseTour}
        onActivateTab={(tab) => navigateToTab(tab, true)}
      />
    </div>
  );
};

// Root application with auth gate
function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(() => api.hasToken());
  const [username, setUsername] = useState<string | null>(() =>
    api.getUsername(),
  );
  const [isSessionExpired, setIsSessionExpired] = useState(false);

  useEffect(() => {
    api.registerOnUnauthorized(() => {
      setIsAuthenticated(false);
      setUsername(null);
      setIsSessionExpired(false);
    });

    api.registerOnSessionExpired(() => {
      setIsSessionExpired(true);
    });
  }, []);

  const handleLoginSuccess = () => {
    setIsAuthenticated(true);
    setUsername(api.getUsername());
    setIsSessionExpired(false);
  };

  const handleLogout = () => {
    api.logout();
    setIsAuthenticated(false);
    setUsername(null);
    setIsSessionExpired(false);
  };

  const handleOverlayLoginSuccess = () => {
    setIsSessionExpired(false);
    api.resolveSessionExpired(true);
    setUsername(api.getUsername());
  };

  const handleOverlayCancel = () => {
    api.resolveSessionExpired(false);
    api.logout();
    setIsSessionExpired(false);
    setIsAuthenticated(false);
    setUsername(null);
  };

  return (
    <ThemeProvider>
      <Toaster />
      {isAuthenticated ? (
        <>
          <MainApp username={username} onLogout={handleLogout} />
          {isSessionExpired && (
            <Login
              onLoginSuccess={handleOverlayLoginSuccess}
              isOverlay={true}
              onCancel={handleOverlayCancel}
            />
          )}
        </>
      ) : (
        <Login onLoginSuccess={handleLoginSuccess} />
      )}
      <FeedbackModal isAuthenticated={isAuthenticated} username={username} />
      <ReleaseNotesButton />
    </ThemeProvider>
  );
}

export default App;
