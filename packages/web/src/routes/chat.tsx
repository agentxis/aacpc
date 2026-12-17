import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import {
  Archive,
  ArchiveRestore,
  Bot,
  FolderOpen,
  Info,
  Loader2,
  MessageSquarePlus,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AcpChatView,
  AcpComposer,
  AcpCwdPicker,
  AcpSessionConfig,
} from "@aacpc/components";
import { Alert, AlertDescription, AlertTitle } from "@aacpc/components/ui/alert";
import { Badge } from "@aacpc/components/ui/badge";
import { Button } from "@aacpc/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@aacpc/components/ui/card";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@aacpc/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@aacpc/components/ui/dropdown-menu";
import { Input } from "@aacpc/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@aacpc/components/ui/select";
import { Skeleton } from "@aacpc/components/ui/skeleton";
import { Spinner } from "@aacpc/components/ui/spinner";

import { api } from "@/lib/api";
import { basename } from "@/lib/format";
import { useSessionStream } from "@/lib/use-session-stream";
import { SessionImportDialog } from "@/components/session-import-dialog";

export function ChatPage() {
  const params = useParams({ strict: false }) as { sessionId?: string };
  if (params.sessionId) return <SessionView sessionId={params.sessionId} />;
  return <NewSessionView />;
}

function NewSessionView() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const bootstrap = useQuery({ queryKey: ["bootstrap"], queryFn: api.bootstrap });
  const search = useSearch({ strict: false }) as { cwd?: string; agent?: string };
  const [agentId, setAgentId] = useState(search.agent ?? "");
  const [cwd, setCwd] = useState(search.cwd ?? "");
  const [title, setTitle] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    if (search.cwd) setCwd(search.cwd);
    if (search.agent) setAgentId(search.agent);
  }, [search.cwd, search.agent]);

  const agents = bootstrap.data?.agents ?? [];
  const configuredDefault = bootstrap.data?.config.defaultAgentId ?? "";
  const selectedId =
    agentId ||
    (agents.some((agent) => agent.id === configuredDefault) ? configuredDefault : "") ||
    agents.find((agent) => agent.detected)?.id ||
    agents[0]?.id ||
    "";
  const effectiveCwd = cwd || bootstrap.data?.config.defaultCwd || "";

  const create = useMutation({
    mutationFn: () =>
      api.createSession({
        agentId: selectedId,
        cwd: effectiveCwd,
        title: title.trim() || undefined,
      }),
    onSuccess: (session) => {
      void queryClient.invalidateQueries({ queryKey: ["sessions"] });
      navigate({ to: "/sessions/$sessionId", params: { sessionId: session.id } });
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : String(error));
    },
  });

  if (bootstrap.isLoading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <Spinner /> 读取配置…
      </div>
    );
  }

  return (
    <div className="flex h-full items-center justify-center overflow-auto p-6">
      <Card className="w-full max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquarePlus data-icon="inline-start" />
            新建会话
          </CardTitle>
          <CardDescription>
            选择一个 Agent 与工作目录。AACPC 会启动该 agent 的本地子进程，通过 stdio 通信。
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium" htmlFor="agent">
              Agent
            </label>
            <Select
              selectedKey={selectedId}
              onSelectionChange={(key) => setAgentId(String(key))}
            >
              <SelectTrigger id="agent">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {agents.map((agent) => (
                  <SelectItem key={agent.id} id={agent.id}>
                    {agent.name}
                    {agent.detected ? "" : "（未检测到）"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {agents.length === 0 ? (
              <Alert variant="destructive">
                <AlertTitle>还没有 agent</AlertTitle>
                <AlertDescription>
                  请先到「Agents」页添加一个可用的 ACP agent。
                </AlertDescription>
              </Alert>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium" htmlFor="session-title">
              会话名称
            </label>
            <Input
              id="session-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="留空自动生成"
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium" htmlFor="cwd">
              工作目录
            </label>
            <div className="flex gap-2">
              <Input
                id="cwd"
                value={effectiveCwd}
                onChange={(event) => setCwd(event.target.value)}
                className="font-mono text-xs"
              />
              <Button variant="outline" onClick={() => setPickerOpen(true)}>
                <FolderOpen data-icon="inline-start" />
                浏览
              </Button>
            </div>
          </div>

          <Button
            onClick={() => create.mutate()}
            isDisabled={!selectedId || !effectiveCwd || create.isPending}
          >
            {create.isPending ? (
              <>
                <Loader2 data-icon="inline-start" className="animate-spin" />
                正在启动 agent…
              </>
            ) : (
              <>
                <Plus data-icon="inline-start" />
                创建会话
              </>
            )}
          </Button>
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            导入 agent 已有会话
          </Button>
        </CardContent>
      </Card>

      <AcpCwdPicker
        open={pickerOpen}
        value={effectiveCwd}
        onOpenChange={setPickerOpen}
        onChange={setCwd}
        loadDirs={api.dirs}
      />
      <SessionImportDialog
        open={importOpen}
        agents={agents}
        defaultAgentId={selectedId}
        onOpenChange={setImportOpen}
      />
    </div>
  );
}

function SessionView({ sessionId }: { sessionId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const sessionQuery = useQuery({
    queryKey: ["session", sessionId],
    queryFn: () => api.session(sessionId),
  });
  const stream = useSessionStream(sessionId);

  const bootstrap = useQuery({ queryKey: ["bootstrap"], queryFn: api.bootstrap });
  const meta = stream.meta ?? sessionQuery.data?.session;
  const agent = bootstrap.data?.agents.find((item) => item.id === meta?.agentId);

  const prompt = useMutation({
    mutationFn: (value: string) => api.prompt(sessionId, value),
    onSuccess: (result) => {
      if (result.error) toast.error(result.error);
      void queryClient.invalidateQueries({ queryKey: ["sessions"] });
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : String(error));
    },
  });

  const cancel = useMutation({ mutationFn: () => api.cancel(sessionId) });
  const answer = useMutation({
    mutationFn: (input: { requestId: string; optionId: string | null }) =>
      api.answerPermission(sessionId, input.requestId, input.optionId),
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });
  const answerElicitation = useMutation({
    mutationFn: (input: {
      requestId: string;
      action: "accept" | "decline" | "cancel";
      content?: Record<string, unknown>;
    }) => api.replyElicitation(sessionId, input.requestId, input.action, input.content),
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });
  const authenticate = useMutation({
    mutationFn: (methodId: string) => api.authenticate(sessionId, methodId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["session", sessionId] });
      toast.success("认证完成");
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteSession(sessionId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["sessions"] });
      navigate({ to: "/" });
    },
  });

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");

  const setConfig = useMutation({
    mutationFn: (input: { configId: string; value: string | boolean }) =>
      api.setConfigOption(sessionId, input.configId, input.value),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["session", sessionId] });
      void queryClient.invalidateQueries({ queryKey: ["sessions"] });
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : String(error)),
  });

  const action = useMutation({
    mutationFn: async (input: {
      kind: "close" | "reopen" | "archive" | "unarchive" | "pin";
      pinned?: boolean;
    }) => {
      if (input.kind === "close") return api.closeSession(sessionId);
      if (input.kind === "reopen") return api.reopenSession(sessionId);
      if (input.kind === "archive") return api.archiveSession(sessionId);
      if (input.kind === "unarchive") return api.unarchiveSession(sessionId);
      return api.pinSession(sessionId, Boolean(input.pinned));
    },
    onSuccess: (next, input) => {
      void queryClient.invalidateQueries({ queryKey: ["session", sessionId] });
      void queryClient.invalidateQueries({ queryKey: ["sessions"] });
      if (input.kind === "archive") {
        toast.success("已归档");
        navigate({ to: "/" });
      } else if (input.kind === "close") {
        toast.success("已关闭会话，历史记录与 agent 会话仍保留");
      } else if (input.kind === "pin") {
        toast.success(next.pinned ? "已置顶" : "已取消置顶");
      } else if (input.kind === "reopen") {
        toast.success("已恢复 agent 会话");
      }
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : String(error)),
  });

  const rename = useMutation({
    mutationFn: () => api.renameSession(sessionId, renameValue.trim()),
    onSuccess: () => {
      setRenameOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["session", sessionId] });
      void queryClient.invalidateQueries({ queryKey: ["sessions"] });
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : String(error)),
  });

  const send = () => {
    const value = text.trim();
    if (!value) return;
    setText("");
    prompt.mutate(value);
  };

  if (!meta) {
    return (
      <div className="flex h-full flex-col gap-3 p-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate font-heading text-sm font-semibold">{meta.title}</h1>
            <Badge variant={meta.status === "error" ? "destructive" : "secondary"}>
              {statusText(meta.status)}
            </Badge>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <Bot className="size-3" />
              {agent?.name ?? meta.agentId}
            </span>
            <span className="flex items-center gap-1 font-mono">
              <FolderOpen className="size-3" />
              {basename(meta.cwd)}
            </span>
          </div>
        </div>

        <AcpSessionConfig
          options={meta.configOptions}
          disabled={Boolean(meta.archivedAt) || meta.status === "closed"}
          onChange={(configId, value) => setConfig.mutate({ configId, value })}
        />

        {meta.modes && meta.modes.availableModes.length > 0 ? (
          <Select
            selectedKey={meta.modes.currentModeId}
            onSelectionChange={(key) => {
              void api.setMode(sessionId, String(key)).catch((error: unknown) =>
                toast.error(error instanceof Error ? error.message : String(error)),
              );
            }}
            isDisabled={Boolean(meta.archivedAt)}
          >
            <SelectTrigger size="sm" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {meta.modes.availableModes.map((mode) => (
                <SelectItem key={mode.id} id={mode.id}>
                  {mode.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        {meta.pinned ? <Pin className="size-3.5 text-primary" /> : null}
        {meta.archivedAt ? <Badge variant="outline">已归档</Badge> : null}

        <DropdownMenuTrigger>
          <Button size="icon-sm" variant="ghost" aria-label="会话操作">
            <MoreHorizontal />
          </Button>
          <DropdownMenu>
            <DropdownMenuItem
              onAction={() => {
                setRenameValue(meta.title);
                setRenameOpen(true);
              }}
            >
              <Pencil />
              重命名
            </DropdownMenuItem>
            <DropdownMenuItem
              onAction={() =>
                action.mutate({ kind: "pin", pinned: !meta.pinned })
              }
            >
              {meta.pinned ? <PinOff /> : <Pin />}
              {meta.pinned ? "取消置顶" : "置顶"}
            </DropdownMenuItem>
            {meta.status === "closed" ? (
              <DropdownMenuItem onAction={() => action.mutate({ kind: "reopen" })}>
                <RotateCcw />
                恢复会话
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onAction={() => action.mutate({ kind: "close" })}>
                <XCircle />
                关闭会话
              </DropdownMenuItem>
            )}
            {meta.archivedAt ? (
              <DropdownMenuItem onAction={() => action.mutate({ kind: "unarchive" })}>
                <ArchiveRestore />
                取消归档
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onAction={() => setArchiveOpen(true)}>
                <Archive />
                归档（隐藏）
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onAction={() => setHelpOpen(true)}>
              <Info />
              会话操作说明
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onAction={() => setDeleteOpen(true)}>
              <Trash2 />
              删除会话（永久）
            </DropdownMenuItem>
          </DropdownMenu>
        </DropdownMenuTrigger>
      </header>

      {stream.error ? (
        <div className="px-4 pt-3">
          <Alert variant="destructive">
            <AlertTitle>会话异常</AlertTitle>
            <AlertDescription>{stream.error}</AlertDescription>
          </Alert>
        </div>
      ) : null}

      {stream.authMethods.length > 0 ? (
        <div className="px-4 pt-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <ShieldCheck data-icon="inline-start" />
                需要认证
              </CardTitle>
              <CardDescription>该 agent 要求先登录，认证后再新建会话。</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {stream.authMethods.map((method) => (
                <Button
                  key={method.id}
                  size="sm"
                  onClick={() => authenticate.mutate(method.id)}
                  isDisabled={authenticate.isPending}
                >
                  {method.name}
                </Button>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      <div className="min-h-0 flex-1">
        {!stream.loaded ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
            <Spinner /> 载入会话…
          </div>
        ) : (
          <AcpChatView
            items={stream.items}
            permissions={stream.permissions}
            elicitations={stream.elicitations}
            prompting={stream.prompting}
            showThoughts={bootstrap.data?.config.showThoughts ?? true}
            defaultToolExpanded={bootstrap.data?.config.showToolOutput ?? false}
            onAnswerPermission={(requestId, optionId) =>
              answer.mutate({ requestId, optionId })
            }
            onAnswerElicitation={(requestId, action, content) =>
              answerElicitation.mutate({ requestId, action, content })
            }
          />
        )}
      </div>

      {meta.archivedAt ? (
        <div className="border-t bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
          该会话已归档，取消归档后可继续对话。
        </div>
      ) : (
        <AcpComposer
          value={text}
          onChange={setText}
          onSend={send}
          onStop={() => cancel.mutate()}
          prompting={stream.prompting}
          disabled={meta.status === "error" && !meta.acpSessionId}
        />
      )}

      <Dialog isOpen={renameOpen} onOpenChange={setRenameOpen}>
        <DialogHeader>
          <DialogTitle>重命名会话</DialogTitle>
        </DialogHeader>
        <Input
          value={renameValue}
          onChange={(event) => setRenameValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") rename.mutate();
          }}
          placeholder="会话名称"
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => setRenameOpen(false)}>
            取消
          </Button>
          <Button
            onClick={() => rename.mutate()}
            isDisabled={!renameValue.trim() || rename.isPending}
          >
            保存
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog
        isOpen={deleteOpen}
        onOpenChange={setDeleteOpen}
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>永久删除这个会话？</DialogTitle>
          <DialogDescription>
            删除前会释放当前 ACP 会话，并移除 AACPC 本地会话记录与事件历史。不会删除 agent
            侧保存的会话，之后仍可从 agent 导入。此操作不可撤销。
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeleteOpen(false)}>
            取消
          </Button>
          <Button
            variant="destructive"
            onClick={() => remove.mutate()}
            isDisabled={remove.isPending}
          >
            删除
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog
        isOpen={archiveOpen}
        onOpenChange={setArchiveOpen}
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>归档这个会话？</DialogTitle>
          <DialogDescription>
            归档会关闭 ACP 会话、把会话从默认列表隐藏，但保留本地记录与 agent 侧会话。
            之后可以在归档视图中取消归档并恢复对话。
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setArchiveOpen(false)}>
            取消
          </Button>
          <Button
            onClick={() => {
              setArchiveOpen(false);
              action.mutate({ kind: "archive" });
            }}
            isDisabled={action.isPending}
          >
            归档
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog isOpen={helpOpen} onOpenChange={setHelpOpen}>
        <DialogHeader>
          <DialogTitle>关闭、归档与删除的区别</DialogTitle>
          <DialogDescription>
            三种操作都只影响 AACPC 本地状态，不会删除 agent 自己保存的会话历史。
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 text-sm">
          <div>
            <p className="font-medium">关闭会话</p>
            <p className="text-muted-foreground">
              释放当前 ACP 会话并停止 agent 处理，保留本地历史，会话仍在列表中；可随时点击「恢复会话」或继续发送消息。
            </p>
          </div>
          <div>
            <p className="font-medium">归档会话</p>
            <p className="text-muted-foreground">
              先关闭再隐藏。默认列表不再显示，本地记录仍保留；可在「视图 → 归档」中查看，取消归档后恢复。
            </p>
          </div>
          <div>
            <p className="font-medium">删除会话</p>
            <p className="text-muted-foreground">
              永久移除 AACPC 本地会话与事件历史，不可撤销。不会删除 agent 侧会话，之后可通过「导入 agent 已有会话」找回。
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => setHelpOpen(false)}>知道了</Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

function statusText(status: string): string {
  switch (status) {
    case "starting":
      return "启动中";
    case "idle":
      return "就绪";
    case "prompting":
      return "运行中";
    case "error":
      return "异常";
    case "closed":
      return "已关闭";
    default:
      return status;
  }
}
