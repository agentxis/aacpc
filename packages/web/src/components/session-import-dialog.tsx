import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Download, FolderOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import type { AgentView } from "@aacpc/protocol";
import { Badge } from "@aacpc/components/ui/badge";
import { Button } from "@aacpc/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@aacpc/components/ui/dialog";
import { Field, FieldLabel } from "@aacpc/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@aacpc/components/ui/select";
import { ScrollArea } from "@aacpc/components/ui/scroll-area";
import { Spinner } from "@aacpc/components/ui/spinner";

import { api } from "@/lib/api";

export interface SessionImportDialogProps {
  open: boolean;
  agents: AgentView[];
  defaultAgentId?: string;
  onOpenChange: (open: boolean) => void;
}

export function SessionImportDialog({
  open,
  agents,
  defaultAgentId,
  onOpenChange,
}: SessionImportDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [agentId, setAgentId] = useState("");

  useEffect(() => {
    if (!open) return;
    const preferred = agents.find((agent) => agent.id === defaultAgentId);
    setAgentId(preferred?.id ?? agents.find((agent) => agent.detected)?.id ?? agents[0]?.id ?? "");
  }, [open, agents, defaultAgentId]);

  const sessions = useQuery({
    queryKey: ["agent-sessions", agentId],
    queryFn: () => api.listAgentSessions(agentId),
    enabled: open && Boolean(agentId),
  });

  const importable = useMutation({
    mutationFn: (input: { sessionId: string; title?: string; cwd: string; updatedAt?: string }) =>
      api.importSession({
        agentId,
        sessionId: input.sessionId,
        title: input.title,
        cwd: input.cwd,
        updatedAt: input.updatedAt,
      }),
    onSuccess: (session) => {
      void queryClient.invalidateQueries({ queryKey: ["sessions"] });
      void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      toast.success("已导入会话");
      onOpenChange(false);
      navigate({ to: "/sessions/$sessionId", params: { sessionId: session.id } });
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : String(error)),
  });

  return (
    <Dialog isOpen={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>导入 agent 已有会话</DialogTitle>
        <DialogDescription>
          通过 ACP session/list 读取 agent 记录的会话，再用 session/load 恢复上下文。
        </DialogDescription>
      </DialogHeader>

      <Field>
        <FieldLabel htmlFor="import-agent">Agent</FieldLabel>
        <Select selectedKey={agentId} onSelectionChange={(key) => setAgentId(String(key))}>
          <SelectTrigger id="import-agent">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {agents.map((agent) => (
              <SelectItem key={agent.id} id={agent.id}>
                {agent.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <ScrollArea className="h-72 rounded-lg border">
        <div className="flex flex-col">
          {sessions.isLoading ? (
            <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
              <Spinner /> 读取 agent 会话…
            </div>
          ) : sessions.isError ? (
            <p className="p-4 text-sm text-destructive">
              {sessions.error instanceof Error ? sessions.error.message : String(sessions.error)}
            </p>
          ) : sessions.data && sessions.data.length > 0 ? (
            sessions.data.map((item) => (
              <div
                key={item.sessionId}
                data-testid={"agent-session-" + item.sessionId}
                className="flex items-start justify-between gap-3 border-b px-3 py-2.5 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">
                      {item.title || item.sessionId}
                    </span>
                    {item.imported ? <Badge variant="secondary">已导入</Badge> : null}
                  </div>
                  <p className="mt-0.5 flex items-center gap-1 truncate font-mono text-xs text-muted-foreground">
                    <FolderOpen className="size-3" />
                    {item.cwd}
                  </p>
                  {item.updatedAt ? (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      更新于 {new Date(item.updatedAt).toLocaleString("zh-CN")}
                    </p>
                  ) : null}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  isDisabled={item.imported || importable.isPending}
                  onClick={() =>
                    importable.mutate({
                      sessionId: item.sessionId,
                      title: item.title,
                      cwd: item.cwd,
                      updatedAt: item.updatedAt,
                    })
                  }
                >
                  <Download data-icon="inline-start" />
                  {item.imported ? "已导入" : "导入"}
                </Button>
              </div>
            ))
          ) : (
            <p className="p-4 text-sm text-muted-foreground">该 agent 没有可导入的会话。</p>
          )}
        </div>
      </ScrollArea>

      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          关闭
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
