import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Bot, Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AcpAgentCard,
  AcpAgentForm,
  useI18n,
  type AgentCardData,
  type AgentFormValue,
} from "@aacpc/components";
import { Badge } from "@aacpc/components/ui/badge";
import { Button } from "@aacpc/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@aacpc/components/ui/dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@aacpc/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@aacpc/components/ui/empty";
import { Input } from "@aacpc/components/ui/input";
import { ScrollArea } from "@aacpc/components/ui/scroll-area";
import { Spinner } from "@aacpc/components/ui/spinner";

import type { AuthMethodView, RegistryAgentView } from "@aacpc/protocol";
import { api, authRequiredFromError } from "@/lib/api";
import { onServerEvent } from "@/lib/ws";
import { AgentAuthPanel } from "@/components/agent-auth-panel";

export function AgentsPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const bootstrap = useQuery({ queryKey: ["bootstrap"], queryFn: api.bootstrap });
  const registry = useQuery({ queryKey: ["agent-registry"], queryFn: api.registry });
  const stats = useQuery({ queryKey: ["stats"], queryFn: api.stats });
  const [keyword, setKeyword] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AgentFormValue | null>(null);
  const [deleting, setDeleting] = useState<AgentCardData | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [agentAuth, setAgentAuth] = useState<{
    agentId: string;
    methods: AuthMethodView[];
    authUrl?: string;
  } | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    void queryClient.invalidateQueries({ queryKey: ["agents"] });
    void queryClient.invalidateQueries({ queryKey: ["stats"] });
  };

  const createAgent = useMutation({
    mutationFn: (value: AgentFormValue) => api.createAgent(toPayload(value)),
    onSuccess: () => {
      refresh();
      toast.success(t("agents.added"));
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });

  const updateAgent = useMutation({
    mutationFn: (value: AgentFormValue) => api.updateAgent(value.id ?? "", toPayload(value)),
    onSuccess: () => {
      refresh();
      toast.success(t("agents.saved"));
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });

  const deleteAgent = useMutation({
    mutationFn: (id: string) => api.deleteAgent(id),
    onSuccess: () => {
      refresh();
      setDeleting(null);
      toast.success(t("agents.deleted"));
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });

  const createSession = useMutation({
    mutationFn: (agentId: string) =>
      api.createSession({
        agentId,
        cwd: bootstrap.data?.config.defaultCwd,
      }),
    onSuccess: (session) => {
      void queryClient.invalidateQueries({ queryKey: ["sessions"] });
      navigate({ to: "/sessions/$sessionId", params: { sessionId: session.id } });
    },
    onError: (error: unknown) => {
      const auth = authRequiredFromError(error);
      if (auth) {
        setAgentAuth({ agentId: auth.agentId, methods: auth.methods });
        return;
      }
      toast.error(error instanceof Error ? error.message : String(error));
    },
  });

  const authenticateAgent = useMutation({
    mutationFn: (input: { agentId: string; methodId: string }) =>
      api.authenticateAgent(input.agentId, input.methodId),
    onSuccess: (_result, input) => {
      toast.success(t("chat.toastAuthenticated"));
      setAgentAuth(null);
      createSession.mutate(input.agentId);
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });

  const authAgentId = agentAuth?.agentId;
  useEffect(() => {
    if (!authAgentId) return;
    return onServerEvent((event) => {
      if (event.type !== "agent.auth" || event.agentId !== authAgentId) return;
      setAgentAuth((current) => {
        if (!current || current.agentId !== authAgentId) return current;
        return {
          ...current,
          methods: event.methods.length > 0 ? event.methods : current.methods,
          authUrl: event.authUrl ?? current.authUrl,
        };
      });
    });
  }, [authAgentId]);

  const addRegistry = useMutation({
    mutationFn: (item: RegistryAgentView) =>
      api.createAgent({
        name: item.name,
        description: item.description,
        command: item.command,
        args: ["acp"],
        env: {},
        installHint: item.installHint,
        type: "registry",
        presetId: item.id,
      }),
    onSuccess: () => {
      refresh();
      toast.success(t("agents.added"));
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : String(error)),
  });

  const killAgent = useMutation({
    mutationFn: (id: string) => api.killAgent(id),
    onSuccess: () => {
      refresh();
      toast.success(t("agents.killed"));
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : String(error)),
  });

  const agents = bootstrap.data?.agents ?? [];
  const statsMap = new Map((stats.data ?? []).map((item) => [item.agentName, item]));
  const sessionsTotal = (stats.data ?? []).reduce((sum, item) => sum + item.sessions, 0);
  const runningTotal = (stats.data ?? []).reduce((sum, item) => sum + item.running, 0);
  const filteredRegistry = (registry.data ?? []).filter((item) => {
    const text = keyword.trim().toLowerCase();
    if (!text) return true;
    return (
      item.id.toLowerCase().includes(text) ||
      item.name.toLowerCase().includes(text) ||
      item.description.toLowerCase().includes(text)
    );
  });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-lg font-semibold">{t("agents.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("agents.description")}</p>
        </div>
        <Button
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          <Plus data-icon="inline-start" />
          {t("agents.add")}
        </Button>
      </div>

      <div className="order-1 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card size="sm">
          <CardHeader>
            <CardDescription>{t("agents.configs")}</CardDescription>
            <CardTitle>{agents.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>{t("agents.available")}</CardDescription>
            <CardTitle>{agents.filter((agent) => agent.detected).length}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>{t("agents.sessionsTotal")}</CardDescription>
            <CardTitle>{sessionsTotal}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>{t("agents.running")}</CardDescription>
            <CardTitle>{runningTotal}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="order-3 flex flex-col gap-4">
      {agentAuth ? (
        <AgentAuthPanel
          methods={agentAuth.methods}
          authUrl={agentAuth.authUrl}
          pending={authenticateAgent.isPending}
          onAuthenticate={(methodId) =>
            authenticateAgent.mutate({ agentId: agentAuth.agentId, methodId })
          }
        />
      ) : null}
      {bootstrap.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner /> {t("agents.loading")}
        </div>
      ) : agents.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("agents.emptyTitle")}</EmptyTitle>
            <EmptyDescription>
              {t("agents.emptyDescriptionBefore")}
              <code>dsh acp</code>
              {t("agents.emptyDescriptionAfter")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {agents.map((agent) => (
            <AcpAgentCard
              key={agent.id}
              agent={{
                ...agent,
                sessions: statsMap.get(agent.id)?.sessions,
                running: statsMap.get(agent.id)?.running,
              }}
              testing={testingId === agent.id}
              killing={killAgent.isPending}
              onNewSession={(agentId) => createSession.mutate(agentId)}
              onKill={(agentId) => killAgent.mutate(agentId)}
              onTest={(agentId) => {
                setTestingId(agentId);
                void api
                  .testAgent(agentId)
                  .then((result) => {
                    if (result.ok) {
                      const extra = result.authMethods?.length
                        ? t("agents.authMethods", { methods: result.authMethods.join(", ") })
                        : "";
                      const url = result.authUrl
                        ? t("agents.authUrl", { url: result.authUrl })
                        : "";
                      toast.success(t("agents.started") + extra + url);
                    } else {
                      toast.error(result.error ?? t("agents.startFailed"));
                    }
                  })
                  .catch((error: unknown) =>
                    toast.error(error instanceof Error ? error.message : String(error)),
                  )
                  .finally(() => setTestingId(null));
              }}
              onEdit={(agentId) => {
                const target = agents.find((item) => item.id === agentId);
                if (!target) return;
                setEditing({
                  id: target.id,
                  name: target.name,
                  description: target.description,
                  command: target.command,
                  args: target.args.join(" "),
                  env: Object.entries(target.env)
                    .map(([key, value]) => key + "=" + value)
                    .join("\n"),
                  installHint: target.installHint ?? "",
                  defaultMode: target.defaultMode ?? "",
                  defaultModel: target.defaultModel ?? "",
                });
                setFormOpen(true);
              }}
              onDelete={(agentId) => {
                const target = agents.find((item) => item.id === agentId);
                if (target) setDeleting(target);
              }}
            />
          ))}
        </div>
      )}

      </div>

      <Card className="order-2">
        <CardHeader>
          <CardTitle>{t("agents.registryTitle")}</CardTitle>
          <div className="relative">
            <Search className="pointer-events-none absolute start-2 top-2.5 size-3.5 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder={t("agents.searchPlaceholder")}
              className="h-8 w-56 ps-7 text-xs"
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {registry.isError ? (
            <div className="flex flex-col gap-2 p-4 text-sm">
              <p className="text-destructive">
                {t("agents.registryLoadFailed")}
                {registry.error instanceof Error
                  ? registry.error.message
                  : String(registry.error)}
              </p>
              <Button
                size="sm"
                variant="outline"
                className="w-fit"
                onClick={() => void registry.refetch()}
              >
                {t("common.retry")}
              </Button>
            </div>
          ) : registry.isLoading ? (
            <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
              <Spinner /> {t("agents.loadingRegistry")}
            </div>
          ) : !registry.data ? (
            <div className="flex flex-col gap-2 p-4 text-sm text-muted-foreground">
              <p>{t("agents.registryEmpty")}</p>
              <Button
                size="sm"
                variant="outline"
                className="w-fit"
                onClick={() => void registry.refetch()}
              >
                {t("agents.reload")}
              </Button>
            </div>
          ) : (
            <ScrollArea className="h-80">
              <div className="flex flex-col">
                {filteredRegistry.map((item) => {
                  const configured = agents.some(
                    (agent) => agent.id === item.id || agent.name === item.id,
                  );
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 border-b px-4 py-2.5 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">{item.name}</span>
                          <Badge variant="outline">v{item.version}</Badge>
                          <Badge variant={item.installed ? "secondary" : "outline"}>
                            {item.installed
                              ? t("agents.installed")
                              : t("agents.notInstalled")}
                          </Badge>
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {item.description} · {item.installHint}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={configured ? "ghost" : "outline"}
                        isDisabled={configured || addRegistry.isPending}
                        onClick={() => addRegistry.mutate(item)}
                      >
                        {configured ? t("agents.addedButton") : t("agents.addButton")}
                      </Button>
                    </div>
                  );
                })}
                {filteredRegistry.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">
                    {t("agents.noMatch")}
                  </p>
                ) : null}
              </div>
            </ScrollArea>
          )}
        </CardContent>
      </Card>

      <div className="order-4 flex items-center gap-2 rounded-xl border bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
        <Bot className="size-4" />
        {t("agents.footer")}
      </div>

      <AcpAgentForm
        open={formOpen}
        initial={editing}
        onOpenChange={setFormOpen}
        onSubmit={async (value) => {
          if (editing?.id) {
            await updateAgent.mutateAsync(value);
          } else {
            await createAgent.mutateAsync(value);
          }
        }}
      />

      <Dialog
        isOpen={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>
            {t("agents.deleteTitle", { name: deleting?.name ?? "" })}
          </DialogTitle>
          <DialogDescription>{t("agents.deleteDescription")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeleting(null)}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="destructive"
            isDisabled={deleteAgent.isPending}
            onClick={() => deleting && deleteAgent.mutate(deleting.id)}
          >
            {t("common.delete")}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

function toPayload(value: AgentFormValue) {
  const env: Record<string, string> = {};
  for (const line of value.env.split("\n")) {
    const index = line.indexOf("=");
    if (index > 0) env[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  return {
    name: value.name.trim(),
    description: value.description.trim(),
    command: value.command.trim(),
    args: value.args.split(/\s+/).filter(Boolean),
    env,
    installHint: value.installHint.trim() || undefined,
    defaultMode: value.defaultMode.trim() || undefined,
    defaultModel: value.defaultModel.trim() || undefined,
  };
}
