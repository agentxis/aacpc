import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Bot, Plus, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AcpAgentCard,
  AcpAgentForm,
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

import type { RegistryAgentView } from "@shared/protocol";
import { api } from "@/lib/api";

export function AgentsPage() {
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

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    void queryClient.invalidateQueries({ queryKey: ["agents"] });
    void queryClient.invalidateQueries({ queryKey: ["stats"] });
  };

  const createAgent = useMutation({
    mutationFn: (value: AgentFormValue) => api.createAgent(toPayload(value)),
    onSuccess: () => {
      refresh();
      toast.success("已添加 agent");
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });

  const updateAgent = useMutation({
    mutationFn: (value: AgentFormValue) => api.updateAgent(value.id ?? "", toPayload(value)),
    onSuccess: () => {
      refresh();
      toast.success("已保存");
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });

  const deleteAgent = useMutation({
    mutationFn: (id: string) => api.deleteAgent(id),
    onSuccess: () => {
      refresh();
      setDeleting(null);
      toast.success("已删除");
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
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });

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
      toast.success("已添加 agent");
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : String(error)),
  });

  const killAgent = useMutation({
    mutationFn: (id: string) => api.killAgent(id),
    onSuccess: () => {
      refresh();
      toast.success("已终止 agent 进程");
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
          <h1 className="font-heading text-lg font-semibold">Agents</h1>
          <p className="text-sm text-muted-foreground">
            管理本机可启动的 ACP agent。命令、参数与环境变量只保存在本机。
          </p>
        </div>
        <Button
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          <Plus data-icon="inline-start" />
          添加 Agent
        </Button>
      </div>

      <div className="order-1 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card size="sm">
          <CardHeader>
            <CardDescription>Agent 配置</CardDescription>
            <CardTitle>{agents.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>可用</CardDescription>
            <CardTitle>{agents.filter((agent) => agent.detected).length}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>会话总数</CardDescription>
            <CardTitle>{sessionsTotal}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>运行中</CardDescription>
            <CardTitle>{runningTotal}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="order-3 flex flex-col gap-4">
      {bootstrap.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner /> 读取 agents…
        </div>
      ) : agents.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>还没有 agent</EmptyTitle>
            <EmptyDescription>添加一个命令，例如 <code>dsh acp</code>。</EmptyDescription>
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
                        ? "，认证方式：" + result.authMethods.join(", ")
                        : "";
                      const url = result.authUrl ? "，授权链接：" + result.authUrl : "";
                      toast.success("agent 已启动" + extra + url);
                    } else {
                      toast.error(result.error ?? "agent 启动失败");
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
          <CardTitle>Agent 仓库</CardTitle>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2 size-3.5 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="搜索 Agent"
              className="h-8 w-56 pl-7 text-xs"
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {registry.isError ? (
            <div className="flex flex-col gap-2 p-4 text-sm">
              <p className="text-destructive">
                Registry 加载失败：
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
                重试
              </Button>
            </div>
          ) : registry.isLoading ? (
            <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
              <Spinner /> 读取 registry…
            </div>
          ) : !registry.data ? (
            <div className="flex flex-col gap-2 p-4 text-sm text-muted-foreground">
              <p>Registry 暂无数据。</p>
              <Button
                size="sm"
                variant="outline"
                className="w-fit"
                onClick={() => void registry.refetch()}
              >
                重新加载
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
                            {item.installed ? "已安装" : "未安装"}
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
                        {configured ? "已添加" : "添加"}
                      </Button>
                    </div>
                  );
                })}
                {filteredRegistry.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">没有匹配的 Agent</p>
                ) : null}
              </div>
            </ScrollArea>
          )}
        </CardContent>
      </Card>

      <div className="order-4 flex items-center gap-2 rounded-xl border bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
        <Bot className="size-4" />
        未检测到的 agent 仍会显示；安装命令见卡片提示。AACPC 不会自动安装。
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
          <DialogTitle>删除 {deleting?.name}？</DialogTitle>
          <DialogDescription>
            只删除本机配置；不会卸载对应命令，也不会删除已有会话记录。
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeleting(null)}>
            取消
          </Button>
          <Button
            variant="destructive"
            isDisabled={deleteAgent.isPending}
            onClick={() => deleting && deleteAgent.mutate(deleting.id)}
          >
            删除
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