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
  Trash2,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AcpChatView,
  AcpComposer,
  AcpCwdPicker,
  AcpSessionConfigHeader,
  useI18n,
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

import type { AuthMethodView } from "@aacpc/protocol";

import { api, authRequiredFromError } from "@/lib/api";
import { basename } from "@/lib/format";
import { useSessionStream } from "@/lib/use-session-stream";
import { onServerEvent } from "@/lib/ws";
import { AgentAuthPanel } from "@/components/agent-auth-panel";
import { SessionImportDialog } from "@/components/session-import-dialog";

export function ChatPage() {
  const params = useParams({ strict: false }) as { sessionId?: string };
  if (params.sessionId) return <SessionView key={params.sessionId} sessionId={params.sessionId} />;
  return <NewSessionView />;
}

function NewSessionView() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const bootstrap = useQuery({ queryKey: ["bootstrap"], queryFn: api.bootstrap });
  const search = useSearch({ strict: false }) as { cwd?: string; agent?: string };
  const [agentId, setAgentId] = useState(search.agent ?? "");
  const [cwd, setCwd] = useState(search.cwd ?? "");
  const [title, setTitle] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [authState, setAuthState] = useState<{
    agentId: string;
    methods: AuthMethodView[];
    authUrl?: string;
  } | null>(null);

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
      const auth = authRequiredFromError(error);
      if (auth) {
        setAuthState({
          agentId: auth.agentId || selectedId,
          methods: auth.methods,
        });
        return;
      }
      toast.error(error instanceof Error ? error.message : String(error));
    },
  });

  const authenticate = useMutation({
    mutationFn: (input: { agentId: string; methodId: string }) =>
      api.authenticateAgent(input.agentId, input.methodId),
    onSuccess: () => {
      toast.success(t("chat.toastAuthenticated"));
      setAuthState(null);
      create.mutate();
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });

  const authAgentId = authState?.agentId;
  useEffect(() => {
    if (!authAgentId) return;
    return onServerEvent((event) => {
      if (event.type !== "agent.auth" || event.agentId !== authAgentId) return;
      setAuthState((current) => {
        if (!current || current.agentId !== authAgentId) return current;
        return {
          ...current,
          methods: event.methods.length > 0 ? event.methods : current.methods,
          authUrl: event.authUrl ?? current.authUrl,
        };
      });
    });
  }, [authAgentId]);

  useEffect(() => {
    setAuthState(null);
  }, [selectedId]);

  if (bootstrap.isLoading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <Spinner /> {t("chat.configLoading")}
      </div>
    );
  }

  return (
    <div className="flex h-full items-center justify-center overflow-auto p-6">
      <Card className="w-full max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquarePlus data-icon="inline-start" />
            {t("chat.newSessionTitle")}
          </CardTitle>
          <CardDescription>{t("chat.newSessionDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium" htmlFor="agent">
              {t("chat.agentLabel")}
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
                    {agent.detected ? "" : t("chat.notDetected")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {agents.length === 0 ? (
              <Alert variant="destructive">
                <AlertTitle>{t("chat.noAgentsTitle")}</AlertTitle>
                <AlertDescription>{t("chat.noAgentsDescription")}</AlertDescription>
              </Alert>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium" htmlFor="session-title">
              {t("chat.sessionName")}
            </label>
            <Input
              id="session-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={t("chat.sessionNamePlaceholder")}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium" htmlFor="cwd">
              {t("chat.workingDirectory")}
            </label>
            <div className="flex gap-2">
              <Input
                id="cwd"
                dir="ltr"
                value={effectiveCwd}
                onChange={(event) => setCwd(event.target.value)}
                className="font-mono text-xs"
              />
              <Button variant="outline" onClick={() => setPickerOpen(true)}>
                <FolderOpen data-icon="inline-start" />
                {t("common.browse")}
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
                {t("chat.startingAgent")}
              </>
            ) : (
              <>
                <Plus data-icon="inline-start" />
                {t("chat.createSession")}
              </>
            )}
          </Button>
          {authState ? (
            <AgentAuthPanel
              methods={authState.methods}
              authUrl={authState.authUrl}
              pending={authenticate.isPending}
              onAuthenticate={(methodId) =>
                authenticate.mutate({ agentId: authState.agentId, methodId })
              }
            />
          ) : null}
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            {t("chat.importExisting")}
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
  const { t } = useI18n();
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
  const [sessionAuthUrl, setSessionAuthUrl] = useState<string | undefined>(undefined);

  const sessionAgentId = meta?.agentId;
  useEffect(() => {
    if (!sessionAgentId) return;
    return onServerEvent((event) => {
      if (event.type === "agent.auth" && event.agentId === sessionAgentId && event.authUrl) {
        setSessionAuthUrl(event.authUrl);
      }
    });
  }, [sessionAgentId]);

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
      setSessionAuthUrl(undefined);
      void queryClient.invalidateQueries({ queryKey: ["session", sessionId] });
      toast.success(t("chat.toastAuthenticated"));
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
        toast.success(t("shell.archived"));
        navigate({ to: "/" });
      } else if (input.kind === "close") {
        toast.success(t("chat.toastClosed"));
      } else if (input.kind === "pin") {
        toast.success(next.pinned ? t("chat.toastPinned") : t("chat.toastUnpinned"));
      } else if (input.kind === "reopen") {
        toast.success(t("chat.toastReopened"));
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
        <div className="min-w-0 flex-[1_1_12rem]">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="min-w-0 truncate font-heading text-sm font-semibold">{meta.title}</h1>
            <Badge
              className="shrink-0"
              variant={meta.status === "error" ? "destructive" : "secondary"}
            >
              {t(statusKey(meta.status))}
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

        <div className="flex min-w-0 items-center gap-3">
          <AcpSessionConfigHeader
            configOptions={meta.configOptions}
            modes={meta.modes}
            disabled={Boolean(meta.archivedAt) || meta.status === "closed"}
            modeDisabled={Boolean(meta.archivedAt)}
            onConfigChange={(configId, value) => setConfig.mutate({ configId, value })}
            onModeChange={(modeId) => {
              void api.setMode(sessionId, modeId).catch((error: unknown) =>
                toast.error(error instanceof Error ? error.message : String(error)),
              );
            }}
          />

          {meta.pinned ? <Pin className="size-3.5 shrink-0 text-primary" /> : null}
          {meta.archivedAt ? (
            <Badge className="shrink-0" variant="outline">
              {t("shell.archived")}
            </Badge>
          ) : null}

          <DropdownMenuTrigger>
            <Button
              className="shrink-0"
              size="icon-sm"
              variant="ghost"
              aria-label={t("chat.sessionActions")}
            >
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
                {t("shell.rename")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onAction={() =>
                  action.mutate({ kind: "pin", pinned: !meta.pinned })
                }
              >
                {meta.pinned ? <PinOff /> : <Pin />}
                {meta.pinned ? t("chat.unpin") : t("chat.pin")}
              </DropdownMenuItem>
              {meta.status === "closed" ? (
                <DropdownMenuItem onAction={() => action.mutate({ kind: "reopen" })}>
                  <RotateCcw />
                  {t("chat.reopen")}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onAction={() => action.mutate({ kind: "close" })}>
                  <XCircle />
                  {t("chat.closeSession")}
                </DropdownMenuItem>
              )}
              {meta.archivedAt ? (
                <DropdownMenuItem onAction={() => action.mutate({ kind: "unarchive" })}>
                  <ArchiveRestore />
                  {t("chat.unarchive")}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onAction={() => setArchiveOpen(true)}>
                  <Archive />
                  {t("chat.archiveHide")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onAction={() => setHelpOpen(true)}>
                <Info />
                {t("chat.sessionHelp")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onAction={() => setDeleteOpen(true)}>
                <Trash2 />
                {t("chat.deletePermanent")}
              </DropdownMenuItem>
            </DropdownMenu>
          </DropdownMenuTrigger>
        </div>
      </header>

      {stream.error ? (
        <div className="px-4 pt-3">
          <Alert variant="destructive">
            <AlertTitle>{t("chat.sessionErrorTitle")}</AlertTitle>
            <AlertDescription>{stream.error}</AlertDescription>
          </Alert>
        </div>
      ) : null}

      {stream.authMethods.length > 0 ? (
        <div className="px-4 pt-3">
          <AgentAuthPanel
            methods={stream.authMethods}
            authUrl={sessionAuthUrl}
            description={t("chat.sessionAuthDescription")}
            pending={authenticate.isPending}
            onAuthenticate={(methodId) => authenticate.mutate(methodId)}
          />
        </div>
      ) : null}

      <div className="min-h-0 flex-1">
        {!stream.loaded ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
            <Spinner /> {t("chat.loadingSession")}
          </div>
        ) : (
          <AcpChatView
            items={stream.items}
            permissions={stream.permissions}
            elicitations={stream.elicitations}
            prompting={stream.prompting}
            showThoughts={bootstrap.data?.config.showThoughts ?? true}
            defaultToolExpanded={bootstrap.data?.config.showToolOutput ?? false}
            hasMore={stream.hasMore}
            loadingOlder={stream.loadingOlder}
            onLoadOlder={() => void stream.loadOlder()}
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
          {t("chat.archivedNotice")}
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
          <DialogTitle>{t("chat.renameTitle")}</DialogTitle>
        </DialogHeader>
        <Input
          value={renameValue}
          onChange={(event) => setRenameValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") rename.mutate();
          }}
          placeholder={t("chat.sessionNameInput")}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => setRenameOpen(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => rename.mutate()}
            isDisabled={!renameValue.trim() || rename.isPending}
          >
            {t("common.save")}
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog
        isOpen={deleteOpen}
        onOpenChange={setDeleteOpen}
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>{t("chat.deleteTitle")}</DialogTitle>
          <DialogDescription>{t("chat.deleteDescription")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeleteOpen(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => remove.mutate()}
            isDisabled={remove.isPending}
          >
            {t("common.delete")}
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog
        isOpen={archiveOpen}
        onOpenChange={setArchiveOpen}
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>{t("chat.archiveTitle")}</DialogTitle>
          <DialogDescription>{t("chat.archiveDescription")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setArchiveOpen(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => {
              setArchiveOpen(false);
              action.mutate({ kind: "archive" });
            }}
            isDisabled={action.isPending}
          >
            {t("shell.archive")}
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog isOpen={helpOpen} onOpenChange={setHelpOpen}>
        <DialogHeader>
          <DialogTitle>{t("chat.helpTitle")}</DialogTitle>
          <DialogDescription>{t("chat.helpDescription")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 text-sm">
          <div>
            <p className="font-medium">{t("chat.helpCloseTitle")}</p>
            <p className="text-muted-foreground">{t("chat.helpCloseBody")}</p>
          </div>
          <div>
            <p className="font-medium">{t("chat.helpArchiveTitle")}</p>
            <p className="text-muted-foreground">{t("chat.helpArchiveBody")}</p>
          </div>
          <div>
            <p className="font-medium">{t("chat.helpDeleteTitle")}</p>
            <p className="text-muted-foreground">{t("chat.helpDeleteBody")}</p>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => setHelpOpen(false)}>{t("chat.gotIt")}</Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

function statusKey(status: string): string {
  switch (status) {
    case "starting":
      return "chat.status.starting";
    case "idle":
      return "chat.status.idle";
    case "prompting":
      return "chat.status.prompting";
    case "error":
      return "chat.status.error";
    case "closed":
      return "chat.status.closed";
    default:
      return status;
  }
}
