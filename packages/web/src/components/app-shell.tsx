import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import {
  Archive,
  ArchiveRestore,
  Bot,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Folder,
  FolderPlus,
  Info,
  List,
  Menu,
  MessageSquarePlus,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AcpElicitationCard,
  cn,
  copyText,
  useI18n,
  type ElicitationRequestView,
} from "@aacpc/components";
import { Alert, AlertDescription, AlertTitle } from "@aacpc/components/ui/alert";
import { Badge } from "@aacpc/components/ui/badge";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@aacpc/components/ui/dialog";
import { Button } from "@aacpc/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@aacpc/components/ui/dropdown-menu";
import { Input } from "@aacpc/components/ui/input";
import { ScrollArea } from "@aacpc/components/ui/scroll-area";
import { Separator } from "@aacpc/components/ui/separator";
import { Sheet, SheetTitle } from "@aacpc/components/ui/sheet";
import { Skeleton } from "@aacpc/components/ui/skeleton";
import { Spinner } from "@aacpc/components/ui/spinner";
import { Toaster } from "@aacpc/components/ui/sonner";

import type { SessionMeta, WorkspaceSummary } from "@aacpc/protocol";
import { api } from "@/lib/api";
import { basename, relativeTime, truncate } from "@/lib/format";
import { clearToken, getToken } from "@/lib/token";
import { onServerEvent, startWs, wsStatusAtom } from "@/lib/ws";
import { AacpcLogo } from "./aacpc-logo";
import { WorkspaceDialog } from "./workspace-dialog";

export function AppShell() {
  const { t, direction } = useI18n();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [requestScopedElicitation, setRequestScopedElicitation] =
    useState<ElicitationRequestView | null>(null);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const wsStatus = useAtomValue(wsStatusAtom);
  const queryClient = useQueryClient();
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: api.sessions });
  const bootstrap = useQuery({ queryKey: ["bootstrap"], queryFn: api.bootstrap });
  const workspaces = useQuery({ queryKey: ["workspaces"], queryFn: api.workspaces });

  useEffect(() => {
    startWs();
    return onServerEvent((event) => {
      if (event.type === "elicitation.request" && !event.request.sessionId) {
        setRequestScopedElicitation(event.request as ElicitationRequestView);
      }
      if (event.type === "elicitation.resolved") {
        setRequestScopedElicitation((current) =>
          current?.id === event.requestId ? null : current,
        );
      }
      if (
        event.type === "session.meta" ||
        (event.type === "session.turn" && event.phase === "end")
      ) {
        void queryClient.invalidateQueries({ queryKey: ["sessions"] });
        void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
        void queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      }
      if (event.type === "schedule.changed") {
        void queryClient.invalidateQueries({ queryKey: ["schedules"] });
      }
    });
  }, [queryClient]);

  if (!getToken()) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <Alert className="max-w-lg">
          <AlertTitle>{t("shell.missingTokenTitle")}</AlertTitle>
          <AlertDescription>
            {t("shell.missingTokenBefore")}
            <code>aacpc</code>
            {t("shell.missingTokenAfter")}
            <code>?token=...</code>
            {t("shell.missingTokenEnd")}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (bootstrap.isError) {
    const message =
      bootstrap.error instanceof Error ? bootstrap.error.message : String(bootstrap.error);
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <Alert variant="destructive" className="max-w-lg">
          <AlertTitle>{t("shell.connectErrorTitle")}</AlertTitle>
          <AlertDescription className="flex flex-col gap-3">
            <span>{message}</span>
            <span>
              {t("shell.reconnectBefore")}
              <code>?token=...</code>
              {t("shell.reconnectAfter")}
            </span>
            <Button
              variant="outline"
              className="w-fit"
              onClick={() => {
                clearToken();
                window.location.reload();
              }}
            >
              {t("shell.clearTokenRetry")}
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const agentNames = new Map(
    (bootstrap.data?.agents ?? []).map((agent) => [agent.id, agent.name]),
  );

  const renderSidebar = (onClose?: () => void) => (
    <SidebarContent
      pathname={pathname}
      sessions={sessions.data ?? []}
      workspaces={workspaces.data ?? []}
      agentNames={agentNames}
      loading={sessions.isLoading || workspaces.isLoading}
      wsStatus={wsStatus}
      onNavigate={() => setMobileOpen(false)}
      onClose={onClose}
    />
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <aside className="hidden w-72 shrink-0 border-r md:flex">{renderSidebar()}</aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 items-center gap-2 border-b px-3 md:hidden">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t("shell.openNav")}
            onClick={() => setMobileOpen(true)}
          >
            <Menu />
          </Button>
          <AacpcLogo className="h-5 w-auto" />
          <ConnectionStatus status={wsStatus} />
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      <Sheet
        isOpen={mobileOpen}
        onOpenChange={setMobileOpen}
        side={direction === "rtl" ? "right" : "left"}
        className="w-72 p-0"
        showCloseButton={false}
      >
        <SheetTitle className="sr-only">{t("shell.nav")}</SheetTitle>
        {renderSidebar(() => setMobileOpen(false))}
      </Sheet>
      <Toaster dir={direction} />
      {requestScopedElicitation ? (
        <div className="fixed end-4 bottom-4 z-40 w-[28rem] max-w-[calc(100vw-2rem)]">
          <AcpElicitationCard
            request={requestScopedElicitation}
            onReply={(requestId, action, content) => {
              setRequestScopedElicitation(null);
              void api
                .replyElicitation("", requestId, action, content)
                .catch((error: unknown) =>
                  toast.error(error instanceof Error ? error.message : String(error)),
                );
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

type ViewMode = "grouped" | "tree" | "flat";
type ArchiveMode = "active" | "all" | "archived";

type SessionDialog =
  | { kind: "rename"; session: SessionMeta }
  | { kind: "archive"; session: SessionMeta }
  | { kind: "delete"; session: SessionMeta };

type SessionActionInput =
  | { session: SessionMeta; kind: "rename"; name: string }
  | { session: SessionMeta; kind: "pin"; pinned: boolean }
  | {
      session: SessionMeta;
      kind: "close" | "reopen" | "archive" | "unarchive" | "delete";
    };

interface SessionRowActions {
  onRename: (session: SessionMeta) => void;
  onPinToggle: (session: SessionMeta) => void;
  onClose: (session: SessionMeta) => void;
  onReopen: (session: SessionMeta) => void;
  onArchive: (session: SessionMeta) => void;
  onDelete: (session: SessionMeta) => void;
  onCopyId: (session: SessionMeta) => void;
}

function SidebarContent({
  pathname,
  sessions,
  workspaces,
  agentNames,
  loading,
  wsStatus,
  onNavigate,
  onClose,
}: {
  pathname: string;
  sessions: SessionMeta[];
  workspaces: WorkspaceSummary[];
  agentNames: Map<string, string>;
  loading: boolean;
  wsStatus: "connecting" | "open" | "closed";
  onNavigate: () => void;
  onClose?: () => void;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [keyword, setKeyword] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [view, setView] = useState<ViewMode>(() => {
    const stored = window.localStorage.getItem("aacpc.sidebar.view");
    return stored === "flat" || stored === "tree" ? stored : "grouped";
  });
  const [archiveMode, setArchiveMode] = useState<ArchiveMode>("active");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<{
    mode: "create" | "rename";
    path: string;
    name: string;
  } | null>(null);
  const [removing, setRemoving] = useState<WorkspaceSummary | null>(null);
  const [sessionDialog, setSessionDialog] = useState<SessionDialog | null>(null);
  const [sessionRenameValue, setSessionRenameValue] = useState("");

  const setViewMode = (next: ViewMode) => {
    setView(next);
    window.localStorage.setItem("aacpc.sidebar.view", next);
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["sessions"] });
    void queryClient.invalidateQueries({ queryKey: ["workspaces"] });
    void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
  };

  const sessionAction = useMutation({
    mutationFn: async (input: SessionActionInput) => {
      const id = input.session.id;
      if (input.kind === "rename") return api.renameSession(id, input.name);
      if (input.kind === "pin") return api.pinSession(id, input.pinned);
      if (input.kind === "close") return api.closeSession(id);
      if (input.kind === "reopen") return api.reopenSession(id);
      if (input.kind === "archive") return api.archiveSession(id);
      if (input.kind === "unarchive") return api.unarchiveSession(id);
      return api.deleteSession(id);
    },
    onSuccess: (_result, input) => {
      refresh();
      if (input.kind !== "delete") {
        void queryClient.invalidateQueries({ queryKey: ["session", input.session.id] });
      }
      if (input.kind === "rename") {
        setSessionDialog(null);
        return;
      }
      if (input.kind === "archive") {
        setSessionDialog(null);
        toast.success(t("shell.archived"));
        if (pathname === `/sessions/${input.session.id}`) {
          onNavigate();
          navigate({ to: "/" });
        }
        return;
      }
      if (input.kind === "delete") {
        setSessionDialog(null);
        toast.success(t("shell.deleted"));
        if (pathname === `/sessions/${input.session.id}`) {
          onNavigate();
          navigate({ to: "/" });
        }
        return;
      }
      if (input.kind === "pin") {
        toast.success(input.pinned ? t("chat.toastPinned") : t("chat.toastUnpinned"));
      } else if (input.kind === "close") {
        toast.success(t("chat.toastClosed"));
      } else if (input.kind === "reopen") {
        toast.success(t("chat.toastReopened"));
      } else if (input.kind === "unarchive") {
        toast.success(t("shell.unarchived"));
      }
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : String(error)),
  });

  const sessionRowActions: SessionRowActions = {
    onRename: (session) => {
      setSessionRenameValue(session.title);
      setSessionDialog({ kind: "rename", session });
    },
    onPinToggle: (session) =>
      sessionAction.mutate({ session, kind: "pin", pinned: !session.pinned }),
    onClose: (session) => sessionAction.mutate({ session, kind: "close" }),
    onReopen: (session) => sessionAction.mutate({ session, kind: "reopen" }),
    onArchive: (session) => {
      if (session.archivedAt) {
        sessionAction.mutate({ session, kind: "unarchive" });
      } else {
        setSessionDialog({ kind: "archive", session });
      }
    },
    onDelete: (session) => setSessionDialog({ kind: "delete", session }),
    onCopyId: (session) => {
      void copyText(session.id).then((ok) => {
        if (ok) toast.success(t("shell.sessionIdCopied"));
        else toast.error(t("shell.sessionIdCopyFailed"));
      });
    },
  };

  const text = keyword.trim().toLowerCase();
  const visible = sessions
    .filter((session) => {
      if (archiveMode === "active") return !session.archivedAt;
      if (archiveMode === "archived") return Boolean(session.archivedAt);
      return true;
    })
    .filter((session) => {
      if (!text) return true;
      return (
        session.title.toLowerCase().includes(text) ||
        session.agentId.toLowerCase().includes(text) ||
        session.cwd.toLowerCase().includes(text)
      );
    })
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

  const favorites = visible.filter((session) => session.pinned && !session.archivedAt);
  const groups = new Map<
    string,
    { path: string; name: string; summary?: WorkspaceSummary; items: SessionMeta[] }
  >();
  for (const workspace of workspaces) {
    groups.set(workspace.path, {
      path: workspace.path,
      name: workspace.name,
      summary: workspace,
      items: [],
    });
  }
  for (const session of visible) {
    let group = groups.get(session.cwd);
    if (!group) {
      group = { path: session.cwd, name: basename(session.cwd), items: [] };
      groups.set(session.cwd, group);
    }
    group.items.push(session);
  }
  const orderedGroups = [...groups.values()]
    .filter((group) => group.items.length > 0 || group.summary?.registered)
    .filter((group) => {
      if (!text) return true;
      return (
        group.name.toLowerCase().includes(text) ||
        group.path.toLowerCase().includes(text) ||
        group.items.length > 0
      );
    });

  const depthByPath = new Map<string, number>();
  for (const group of [...orderedGroups].sort((a, b) => a.path.length - b.path.length)) {
    let depth = 0;
    for (const other of orderedGroups) {
      if (other.path === group.path) continue;
      const root = other.path.replace(/\/+$/, "");
      if (group.path !== root && group.path.startsWith(root + "/")) {
        depth = Math.max(depth, (depthByPath.get(other.path) ?? 0) + 1);
      }
    }
    depthByPath.set(group.path, depth);
  }

  const toggleCollapsed = (path: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const openWorkspaceSession = (path: string) => {
    onNavigate();
    navigate({ to: "/", search: { cwd: path } as never });
  };

  const saveWorkspace = async (path: string, name: string) => {
    if (dialog?.mode === "create") {
      await api.createWorkspace(path, name || undefined);
      toast.success(t("shell.workspaceCreated"));
    } else if (dialog?.mode === "rename") {
      await api.renameWorkspace(path, name);
      toast.success(t("shell.workspaceRenamed"));
    }
    refresh();
  };

  const removeWorkspace = async () => {
    if (!removing) return;
    try {
      const result = await api.removeWorkspace(removing.path);
      if (result.ok) toast.success(t("shell.unregistered"));
      else toast.error(t("shell.cannotUnregister"));
      setRemoving(null);
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center justify-between gap-2 border-b px-4">
        <Link to="/" onClick={onNavigate} className="flex items-center gap-2">
          <AacpcLogo className="h-6 w-auto" />
        </Link>
        <div className="flex items-center gap-1">
          <ConnectionStatus status={wsStatus} />
          {onClose ? (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("shell.closeNav")}
              onClick={onClose}
            >
              <X />
            </Button>
          ) : null}
        </div>
      </div>

      <div className="p-3">
        <Button
          className="w-full justify-start gap-2"
          onClick={() => {
            onNavigate();
            navigate({ to: "/" });
          }}
        >
          <MessageSquarePlus data-icon="inline-start" />
          {t("shell.newSession")}
        </Button>
      </div>

      <div className="flex items-center justify-between px-3 pb-1 text-xs text-muted-foreground">
        <span>{t("shell.workspaces")}</span>
        <div className="flex items-center gap-0.5">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t("shell.search")}
            onClick={() => setSearchOpen((value) => !value)}
          >
            <Search />
          </Button>
          <ViewMenu
            view={view}
            archiveMode={archiveMode}
            onView={setViewMode}
            onArchive={setArchiveMode}
          />
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t("shell.newWorkspace")}
            onClick={() =>
              setDialog({ mode: "create", path: "", name: "" })
            }
          >
            <FolderPlus />
          </Button>
        </div>
      </div>

      {searchOpen ? (
        <div className="px-3 pb-2">
          <Input
            autoFocus
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setKeyword("");
                setSearchOpen(false);
              }
            }}
            placeholder={t("shell.searchPlaceholder")}
            className="h-7 text-xs"
          />
        </div>
      ) : null}

      <ScrollArea className="min-h-0 min-w-0 flex-1">
        <div className="flex min-w-0 flex-col gap-1 px-2 pb-3">
          {loading ? (
            <div className="flex flex-col gap-2 p-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : (
            <>
              {favorites.length > 0 ? (
                <div className="mb-1 flex flex-col gap-0.5">
                  <div className="flex items-center gap-1 px-3 py-1 text-[11px] font-medium text-muted-foreground">
                    <Pin className="size-3" />
                    {t("shell.favorites")}
                  </div>
                  {favorites.map((session) => (
                    <SessionRow
                      key={"fav-" + session.id}
                      session={session}
                      active={pathname === "/sessions/" + session.id}
                      agentName={agentNames.get(session.agentId) ?? session.agentId}
                      onNavigate={onNavigate}
                      actions={sessionRowActions}
                    />
                  ))}
                </div>
              ) : null}

              {view === "flat"
                ? visible.map((session) => (
                    <SessionRow
                      key={session.id}
                      session={session}
                      active={pathname === "/sessions/" + session.id}
                      agentName={agentNames.get(session.agentId) ?? session.agentId}
                      onNavigate={onNavigate}
                      actions={sessionRowActions}
                    />
                  ))
                : orderedGroups.map((group) => {
                    const isCollapsed = collapsed.has(group.path);
                    return (
                      <div
                        key={group.path}
                        className="flex flex-col gap-0.5"
                        style={{
                          marginLeft:
                            view === "tree" ? (depthByPath.get(group.path) ?? 0) * 12 : 0,
                        }}
                      >
                        <div className="group/workspace flex items-center gap-1 rounded-lg px-1">
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            aria-label={
                              isCollapsed ? t("shell.expand") : t("shell.collapse")
                            }
                            onClick={() => toggleCollapsed(group.path)}
                          >
                            {isCollapsed ? (
                              <ChevronRight className="rtl:rotate-180" />
                            ) : (
                              <ChevronDown />
                            )}
                          </Button>
                          <button
                            type="button"
                            className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left text-xs font-medium text-muted-foreground hover:text-foreground"
                            onClick={() => toggleCollapsed(group.path)}
                          >
                            <Folder className="size-3.5 shrink-0" />
                            <span className="truncate">{group.name}</span>
                            <span className="text-[10px] text-muted-foreground/60">
                              {group.items.length}
                            </span>
                          </button>
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            aria-label={t("shell.newSessionInWorkspace")}
                            onClick={() => openWorkspaceSession(group.path)}
                          >
                            <MessageSquarePlus />
                          </Button>
                          <DropdownMenuTrigger>
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              aria-label={t("shell.workspaceActions")}
                            >
                              <MoreHorizontal />
                            </Button>
                            <DropdownMenu>
                              <DropdownMenuLabel className="truncate">
                                {group.name}
                              </DropdownMenuLabel>
                              <DropdownMenuItem
                                onAction={() => openWorkspaceSession(group.path)}
                              >
                                <MessageSquarePlus />
                                {t("shell.newSessionHere")}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onAction={() =>
                                  setDialog({
                                    mode: "rename",
                                    path: group.path,
                                    name: group.name,
                                  })
                                }
                              >
                                <Settings />
                                {t("shell.rename")}
                              </DropdownMenuItem>
                              {group.summary?.registered ? (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    variant="destructive"
                                    onAction={() =>
                                      setRemoving(group.summary ?? null)
                                    }
                                  >
                                    <Archive />
                                    {t("shell.unregister")}
                                  </DropdownMenuItem>
                                </>
                              ) : null}
                            </DropdownMenu>
                          </DropdownMenuTrigger>
                        </div>
                        {!isCollapsed
                          ? group.items.map((session) => (
                              <SessionRow
                                key={session.id}
                                session={session}
                                active={pathname === "/sessions/" + session.id}
                                agentName={
                                  agentNames.get(session.agentId) ?? session.agentId
                                }
                                onNavigate={onNavigate}
                                actions={sessionRowActions}
                              />
                            ))
                          : null}
                      </div>
                    );
                  })}

              {visible.length === 0 && !loading ? (
                <p className="px-3 py-6 text-xs text-muted-foreground">
                  {text
                    ? t("shell.emptySearch")
                    : archiveMode === "archived"
                      ? t("shell.emptyArchived")
                      : t("shell.empty")}
                </p>
              ) : null}
            </>
          )}
        </div>
      </ScrollArea>

      <Separator />
      <nav className="flex flex-col gap-0.5 p-2">
        <NavLink
          to="/schedules"
          icon={CalendarClock}
          label={t("shell.navSchedules")}
          active={pathname === "/schedules"}
          onClick={onNavigate}
        />
        <NavLink
          to="/agents"
          icon={Bot}
          label={t("shell.navAgents")}
          active={pathname === "/agents"}
          onClick={onNavigate}
        />
        <NavLink
          to="/settings"
          icon={Settings}
          label={t("shell.navSettings")}
          active={pathname === "/settings"}
          onClick={onNavigate}
        />
        <NavLink
          to="/about"
          icon={Info}
          label={t("shell.navAbout")}
          active={pathname === "/about"}
          onClick={onNavigate}
        />
      </nav>

      <WorkspaceDialog
        open={dialog !== null}
        mode={dialog?.mode ?? "create"}
        initialPath={dialog?.path ?? ""}
        initialName={dialog?.name ?? ""}
        onOpenChange={(open) => !open && setDialog(null)}
        onSubmit={saveWorkspace}
      />

      <Dialog
        isOpen={Boolean(removing)}
        onOpenChange={(open) => !open && setRemoving(null)}
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>{t("shell.unregisterTitle")}</DialogTitle>
          <DialogDescription>{t("shell.unregisterDescription")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setRemoving(null)}>
            {t("common.cancel")}
          </Button>
          <Button variant="destructive" onClick={() => void removeWorkspace()}>
            {t("shell.unregisterConfirm")}
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog
        isOpen={sessionDialog?.kind === "rename"}
        onOpenChange={(open) => !open && setSessionDialog(null)}
      >
        <DialogHeader>
          <DialogTitle>{t("chat.renameTitle")}</DialogTitle>
          {sessionDialog?.kind === "rename" ? (
            <DialogDescription className="truncate">
              {sessionDialog.session.title}
            </DialogDescription>
          ) : null}
        </DialogHeader>
        <Input
          value={sessionRenameValue}
          onChange={(event) => setSessionRenameValue(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              sessionDialog?.kind === "rename" &&
              sessionRenameValue.trim() &&
              !sessionAction.isPending
            ) {
              sessionAction.mutate({
                session: sessionDialog.session,
                kind: "rename",
                name: sessionRenameValue.trim(),
              });
            }
          }}
          placeholder={t("chat.sessionNameInput")}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => setSessionDialog(null)}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => {
              if (sessionDialog?.kind !== "rename") return;
              sessionAction.mutate({
                session: sessionDialog.session,
                kind: "rename",
                name: sessionRenameValue.trim(),
              });
            }}
            isDisabled={!sessionRenameValue.trim() || sessionAction.isPending}
          >
            {t("common.save")}
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog
        isOpen={sessionDialog?.kind === "archive"}
        onOpenChange={(open) => !open && setSessionDialog(null)}
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>{t("chat.archiveTitle")}</DialogTitle>
          <DialogDescription>{t("chat.archiveDescription")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setSessionDialog(null)}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => {
              if (sessionDialog?.kind !== "archive") return;
              sessionAction.mutate({
                session: sessionDialog.session,
                kind: "archive",
              });
            }}
            isDisabled={sessionAction.isPending}
          >
            {t("shell.archive")}
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog
        isOpen={sessionDialog?.kind === "delete"}
        onOpenChange={(open) => !open && setSessionDialog(null)}
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>{t("chat.deleteTitle")}</DialogTitle>
          <DialogDescription>{t("chat.deleteDescription")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setSessionDialog(null)}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              if (sessionDialog?.kind !== "delete") return;
              sessionAction.mutate({
                session: sessionDialog.session,
                kind: "delete",
              });
            }}
            isDisabled={sessionAction.isPending}
          >
            {t("common.delete")}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

function SessionRow({
  session,
  active,
  agentName,
  onNavigate,
  actions,
}: {
  session: SessionMeta;
  active: boolean;
  agentName: string;
  onNavigate: () => void;
  actions: SessionRowActions;
}) {
  const { t, locale } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const archived = Boolean(session.archivedAt);
  const quickActionsClass = cn(
    "items-center gap-0.5",
    menuOpen ? "flex" : "hidden group-hover/session:flex group-focus-within/session:flex",
  );
  return (
    <div
      data-session-id={session.id}
      className={cn(
        "group/session ms-4 flex min-w-0 items-start rounded-xl text-sm transition-colors",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
      )}
    >
      <Link
        to="/sessions/$sessionId"
        params={{ sessionId: session.id }}
        onClick={onNavigate}
        className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-xl px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex min-w-0 items-center justify-between gap-2">
          <span className="truncate font-medium" title={session.title}>
            {truncate(session.title, 24)}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {session.pinned ? <Pin className="size-3 text-primary" /> : null}
            <StatusDot status={session.status} />
          </span>
        </span>
        <span className="flex min-w-0 items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="truncate">{agentName}</span>
          <span className="shrink-0">
            {archived ? t("shell.archived") : relativeTime(session.updatedAt, locale)}
          </span>
        </span>
      </Link>
      <div className="flex shrink-0 items-center gap-0.5 pe-1 pt-1.5">
        <span className={quickActionsClass}>
          {archived ? (
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={t("chat.unarchive")}
              onClick={() => actions.onArchive(session)}
            >
              <ArchiveRestore />
            </Button>
          ) : (
            <>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={session.pinned ? t("chat.unpin") : t("chat.pin")}
                onClick={() => actions.onPinToggle(session)}
              >
                {session.pinned ? <PinOff /> : <Pin />}
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={t("shell.archive")}
                onClick={() => actions.onArchive(session)}
              >
                <Archive />
              </Button>
            </>
          )}
        </span>
        <DropdownMenuTrigger onOpenChange={setMenuOpen}>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t("shell.sessionRowActions", { title: session.title })}
          >
            <MoreHorizontal />
          </Button>
          <DropdownMenu className="w-auto min-w-44">
            <DropdownMenuLabel className="max-w-52 truncate">
              {session.title}
            </DropdownMenuLabel>
            {!archived ? (
              <DropdownMenuItem onAction={() => actions.onPinToggle(session)}>
                {session.pinned ? <PinOff /> : <Pin />}
                {session.pinned ? t("chat.unpin") : t("chat.pin")}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onAction={() => actions.onRename(session)}>
              <Pencil />
              {t("shell.rename")}
            </DropdownMenuItem>
            {!archived ? (
              session.status === "closed" ? (
                <DropdownMenuItem onAction={() => actions.onReopen(session)}>
                  <RotateCcw />
                  {t("chat.reopen")}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onAction={() => actions.onClose(session)}>
                  <XCircle />
                  {t("chat.closeSession")}
                </DropdownMenuItem>
              )
            ) : null}
            <DropdownMenuItem onAction={() => actions.onCopyId(session)}>
              <Copy />
              {t("shell.copySessionId")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {archived ? (
              <DropdownMenuItem onAction={() => actions.onArchive(session)}>
                <ArchiveRestore />
                {t("chat.unarchive")}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onAction={() => actions.onArchive(session)}>
                <Archive />
                {t("chat.archiveHide")}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onAction={() => actions.onDelete(session)}
            >
              <Trash2 />
              {t("chat.deletePermanent")}
            </DropdownMenuItem>
          </DropdownMenu>
        </DropdownMenuTrigger>
      </div>
    </div>
  );
}

function ViewMenu({
  view,
  archiveMode,
  onView,
  onArchive,
}: {
  view: ViewMode;
  archiveMode: ArchiveMode;
  onView: (view: ViewMode) => void;
  onArchive: (mode: ArchiveMode) => void;
}) {
  const { t } = useI18n();
  return (
    <DropdownMenuTrigger>
      <Button size="icon-xs" variant="ghost" aria-label={t("shell.view")}>
        <List />
      </Button>
      <DropdownMenu>
        <DropdownMenuLabel>{t("shell.view")}</DropdownMenuLabel>
        <DropdownMenuItem onAction={() => onView("grouped")}>
          <Folder />
          {t("shell.viewGrouped")}
          {view === "grouped" ? <Check className="ms-auto" /> : null}
        </DropdownMenuItem>
        <DropdownMenuItem onAction={() => onView("tree")}>
          <Folder />
          {t("shell.viewTree")}
          {view === "tree" ? <Check className="ms-auto" /> : null}
        </DropdownMenuItem>
        <DropdownMenuItem onAction={() => onView("flat")}>
          <List />
          {t("shell.viewFlat")}
          {view === "flat" ? <Check className="ms-auto" /> : null}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t("shell.archive")}</DropdownMenuLabel>
        <DropdownMenuItem onAction={() => onArchive("active")}>
          {t("shell.hideArchived")}
          {archiveMode === "active" ? <Check className="ms-auto" /> : null}
        </DropdownMenuItem>
        <DropdownMenuItem onAction={() => onArchive("all")}>
          {t("shell.showAll")}
          {archiveMode === "all" ? <Check className="ms-auto" /> : null}
        </DropdownMenuItem>
        <DropdownMenuItem onAction={() => onArchive("archived")}>
          {t("shell.onlyArchived")}
          {archiveMode === "archived" ? <Check className="ms-auto" /> : null}
        </DropdownMenuItem>
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}

function NavLink({
  to,
  icon: Icon,
  label,
  active,
  onClick,
}: {
  to: string;
  icon: typeof Bot;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-primary/10 text-primary"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon className="size-4" />
      {label}
    </Link>
  );
}

function ConnectionStatus({ status }: { status: "connecting" | "open" | "closed" }) {
  const { t } = useI18n();
  if (status === "open") {
    return (
      <Badge variant="secondary" className="gap-1">
        <Wifi data-icon="inline-start" className="text-emerald-600" />
        {t("shell.connected")}
      </Badge>
    );
  }
  if (status === "connecting") {
    return (
      <Badge variant="outline" className="gap-1">
        <Spinner className="size-3" />
        {t("shell.connecting")}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-1 text-destructive">
      <WifiOff data-icon="inline-start" />
      {t("shell.disconnected")}
    </Badge>
  );
}

function StatusDot({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "size-2 shrink-0 rounded-full",
        status === "prompting" && "bg-amber-500",
        status === "error" && "bg-destructive",
        status === "idle" && "bg-emerald-500",
        status === "starting" && "bg-sky-500",
        status === "closed" && "bg-muted-foreground",
      )}
    />
  );
}
