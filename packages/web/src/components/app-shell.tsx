import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import {
  Archive,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  Info,
  List,
  Menu,
  MessageSquarePlus,
  MoreHorizontal,
  Pin,
  Search,
  Settings,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AcpElicitationCard,
  cn,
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
import { Sheet, SheetContent, SheetTitle } from "@aacpc/components/ui/sheet";
import { Skeleton } from "@aacpc/components/ui/skeleton";
import { Spinner } from "@aacpc/components/ui/spinner";
import { Toaster } from "@aacpc/components/ui/sonner";

import type { SessionMeta, WorkspaceSummary } from "@aacpc/protocol";
import { api } from "@/lib/api";
import { basename, relativeTime, truncate } from "@/lib/format";
import { clearToken, getToken } from "@/lib/token";
import { onServerEvent, startWs, wsStatusAtom } from "@/lib/ws";
import { WorkspaceDialog } from "./workspace-dialog";

export function AppShell() {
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
    });
  }, [queryClient]);

  if (!getToken()) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <Alert className="max-w-lg">
          <AlertTitle>缺少访问令牌</AlertTitle>
          <AlertDescription>
            请通过 <code>aacpc</code> 命令打印的地址访问（地址里带
            <code>?token=...</code>），不要直接打开端口。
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
          <AlertTitle>无法连接到 AACPC</AlertTitle>
          <AlertDescription className="flex flex-col gap-3">
            <span>{message}</span>
            <span>
              如果 AACPC 重启过，旧标签页里的 token 会失效。请使用 AACPC
              最新打印的带 <code>?token=...</code> 的地址重新打开。
            </span>
            <Button
              variant="outline"
              className="w-fit"
              onClick={() => {
                clearToken();
                window.location.reload();
              }}
            >
              清除旧令牌并重试
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const agentNames = new Map(
    (bootstrap.data?.agents ?? []).map((agent) => [agent.id, agent.name]),
  );

  const sidebar = (
    <SidebarContent
      pathname={pathname}
      sessions={sessions.data ?? []}
      workspaces={workspaces.data ?? []}
      agentNames={agentNames}
      loading={sessions.isLoading || workspaces.isLoading}
      wsStatus={wsStatus}
      onNavigate={() => setMobileOpen(false)}
    />
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <aside className="hidden w-72 shrink-0 border-r md:flex">{sidebar}</aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 items-center gap-2 border-b px-3 md:hidden">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="打开导航"
            onClick={() => setMobileOpen(true)}
          >
            <Menu />
          </Button>
          <span className="text-sm font-medium">AACPC</span>
          <ConnectionStatus status={wsStatus} />
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      <Sheet isOpen={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 p-0">
          <SheetTitle className="sr-only">导航</SheetTitle>
          {sidebar}
        </SheetContent>
      </Sheet>
      <Toaster />
      {requestScopedElicitation ? (
        <div className="fixed right-4 bottom-4 z-40 w-[28rem] max-w-[calc(100vw-2rem)]">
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

function SidebarContent({
  pathname,
  sessions,
  workspaces,
  agentNames,
  loading,
  wsStatus,
  onNavigate,
}: {
  pathname: string;
  sessions: SessionMeta[];
  workspaces: WorkspaceSummary[];
  agentNames: Map<string, string>;
  loading: boolean;
  wsStatus: "connecting" | "open" | "closed";
  onNavigate: () => void;
}) {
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

  const setViewMode = (next: ViewMode) => {
    setView(next);
    window.localStorage.setItem("aacpc.sidebar.view", next);
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["sessions"] });
    void queryClient.invalidateQueries({ queryKey: ["workspaces"] });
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
      toast.success("工作区已创建");
    } else if (dialog?.mode === "rename") {
      await api.renameWorkspace(path, name);
      toast.success("工作区已重命名");
    }
    refresh();
  };

  const removeWorkspace = async () => {
    if (!removing) return;
    try {
      const result = await api.removeWorkspace(removing.path);
      if (result.ok) toast.success("已移出登记");
      else toast.error("该工作区来自会话自动发现，无法移出");
      setRemoving(null);
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center justify-between gap-2 border-b px-4">
        <Link to="/" onClick={onNavigate} className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
            A
          </span>
          <span className="font-heading text-sm font-semibold">AACPC</span>
        </Link>
        <ConnectionStatus status={wsStatus} />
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
          新建会话
        </Button>
      </div>

      <div className="flex items-center justify-between px-3 pb-1 text-xs text-muted-foreground">
        <span>工作区</span>
        <div className="flex items-center gap-0.5">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="搜索"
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
            aria-label="新建工作区"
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
            placeholder="搜索会话/工作区"
            className="h-7 text-xs"
          />
        </div>
      ) : null}

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1 px-2 pb-3">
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
                    收藏
                  </div>
                  {favorites.map((session) => (
                    <SessionRow
                      key={"fav-" + session.id}
                      session={session}
                      active={pathname === "/sessions/" + session.id}
                      agentName={agentNames.get(session.agentId) ?? session.agentId}
                      onNavigate={onNavigate}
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
                            aria-label={isCollapsed ? "展开" : "折叠"}
                            onClick={() => toggleCollapsed(group.path)}
                          >
                            {isCollapsed ? <ChevronRight /> : <ChevronDown />}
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
                            aria-label="在此工作区新建会话"
                            onClick={() => openWorkspaceSession(group.path)}
                          >
                            <MessageSquarePlus />
                          </Button>
                          <DropdownMenuTrigger>
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              aria-label="工作区操作"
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
                                在此新建会话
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
                                重命名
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
                                    移出登记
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
                              />
                            ))
                          : null}
                      </div>
                    );
                  })}

              {visible.length === 0 && !loading ? (
                <p className="px-3 py-6 text-xs text-muted-foreground">
                  {text
                    ? "没有匹配的会话"
                    : archiveMode === "archived"
                      ? "没有归档会话"
                      : "还没有会话。点击「新建会话」选择一个 agent 开始。"}
                </p>
              ) : null}
            </>
          )}
        </div>
      </ScrollArea>

      <Separator />
      <nav className="flex flex-col gap-0.5 p-2">
        <NavLink
          to="/agents"
          icon={Bot}
          label="Agents"
          active={pathname === "/agents"}
          onClick={onNavigate}
        />
        <NavLink
          to="/settings"
          icon={Settings}
          label="设置"
          active={pathname === "/settings"}
          onClick={onNavigate}
        />
        <NavLink
          to="/about"
          icon={Info}
          label="关于"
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
          <DialogTitle>移出工作区登记？</DialogTitle>
          <DialogDescription>
            不会删除目录或会话；已有会话仍会按 cwd 自动发现。
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setRemoving(null)}>
            取消
          </Button>
          <Button variant="destructive" onClick={() => void removeWorkspace()}>
            移出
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
}: {
  session: SessionMeta;
  active: boolean;
  agentName: string;
  onNavigate: () => void;
}) {
  return (
    <Link
      to="/sessions/$sessionId"
      params={{ sessionId: session.id }}
      onClick={onNavigate}
      className={cn(
        "ml-4 flex flex-col gap-0.5 rounded-xl px-3 py-2 text-sm transition-colors",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="truncate font-medium">{truncate(session.title, 24)}</span>
        <span className="flex shrink-0 items-center gap-1">
          {session.pinned ? <Pin className="size-3 text-primary" /> : null}
          <StatusDot status={session.status} />
        </span>
      </span>
      <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="truncate">{agentName}</span>
        <span className="shrink-0">
          {session.archivedAt ? "已归档" : relativeTime(session.updatedAt)}
        </span>
      </span>
    </Link>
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
  return (
    <DropdownMenuTrigger>
      <Button size="icon-xs" variant="ghost" aria-label="视图选项">
        <List />
      </Button>
      <DropdownMenu>
        <DropdownMenuLabel>视图</DropdownMenuLabel>
        <DropdownMenuItem onAction={() => onView("grouped")}>
          <Folder />
          按工作区分组
          {view === "grouped" ? <Check className="ml-auto" /> : null}
        </DropdownMenuItem>
        <DropdownMenuItem onAction={() => onView("tree")}>
          <Folder />
          按工作区树
          {view === "tree" ? <Check className="ml-auto" /> : null}
        </DropdownMenuItem>
        <DropdownMenuItem onAction={() => onView("flat")}>
          <List />
          平铺
          {view === "flat" ? <Check className="ml-auto" /> : null}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>归档</DropdownMenuLabel>
        <DropdownMenuItem onAction={() => onArchive("active")}>
          隐藏归档
          {archiveMode === "active" ? <Check className="ml-auto" /> : null}
        </DropdownMenuItem>
        <DropdownMenuItem onAction={() => onArchive("all")}>
          显示全部
          {archiveMode === "all" ? <Check className="ml-auto" /> : null}
        </DropdownMenuItem>
        <DropdownMenuItem onAction={() => onArchive("archived")}>
          仅归档
          {archiveMode === "archived" ? <Check className="ml-auto" /> : null}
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
  if (status === "open") {
    return (
      <Badge variant="secondary" className="gap-1">
        <Wifi data-icon="inline-start" className="text-emerald-600" />
        已连接
      </Badge>
    );
  }
  if (status === "connecting") {
    return (
      <Badge variant="outline" className="gap-1">
        <Spinner className="size-3" />
        连接中
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-1 text-destructive">
      <WifiOff data-icon="inline-start" />
      已断开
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
