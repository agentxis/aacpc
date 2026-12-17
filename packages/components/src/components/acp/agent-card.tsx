import { CheckCircle2, Plus, Power, RefreshCw, Settings2, Trash2, XCircle } from "lucide-react";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "../ui/card";

export interface AgentCardData {
  id: string;
  name: string;
  description: string;
  command: string;
  args: string[];
  detected: boolean;
  resolvedPath?: string;
  installHint?: string;
  defaultMode?: string;
  defaultModel?: string;
  sessions?: number;
  running?: number;
}

export interface AcpAgentCardProps {
  agent: AgentCardData;
  testing: boolean;
  onNewSession: (agentId: string) => void;
  onTest: (agentId: string) => void;
  onEdit: (agentId: string) => void;
  onDelete: (agentId: string) => void;
  onKill: (agentId: string) => void;
  killing: boolean;
}

export function AcpAgentCard({
  agent,
  testing,
  onNewSession,
  onTest,
  onEdit,
  onDelete,
  onKill,
  killing,
}: AcpAgentCardProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2">
              <span className="truncate">{agent.name}</span>
              {agent.detected ? (
                <Badge variant="secondary">
                  <CheckCircle2 data-icon="inline-start" />
                  已安装
                </Badge>
              ) : (
                <Badge variant="outline">
                  <XCircle data-icon="inline-start" />
                  未检测到
                </Badge>
              )}
            </CardTitle>
            <CardDescription className="mt-1 line-clamp-2">
              {agent.description || "自定义 ACP agent"}
            </CardDescription>
            {agent.sessions !== undefined ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {agent.sessions} 个会话
                {agent.running ? " · " + agent.running + " 个运行中" : ""}
              </p>
            ) : null}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <code className="truncate rounded-md bg-muted px-2 py-1 font-mono text-xs">
          {[agent.command, ...agent.args].join(" ")}
        </code>
        {agent.defaultModel || agent.defaultMode ? (
          <p className="truncate text-xs text-muted-foreground">
            默认{agent.defaultModel ? "模型 " + agent.defaultModel : ""}
            {agent.defaultModel && agent.defaultMode ? " · " : ""}
            {agent.defaultMode ? "模式 " + agent.defaultMode : ""}
          </p>
        ) : null}
        {agent.resolvedPath ? (
          <p className="truncate text-xs text-muted-foreground">{agent.resolvedPath}</p>
        ) : agent.installHint ? (
          <p className="text-xs text-muted-foreground">安装：{agent.installHint}</p>
        ) : null}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => onNewSession(agent.id)} isDisabled={!agent.detected}>
          <Plus data-icon="inline-start" />
          新建会话
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onTest(agent.id)}
          isDisabled={testing}
        >
          <RefreshCw data-icon="inline-start" className={testing ? "animate-spin" : undefined} />
          测试
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onKill(agent.id)}
          isDisabled={killing || !agent.detected}
        >
          <Power data-icon="inline-start" />
          终止
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onEdit(agent.id)}>
          <Settings2 data-icon="inline-start" />
          编辑
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive"
          onClick={() => onDelete(agent.id)}
        >
          <Trash2 data-icon="inline-start" />
          删除
        </Button>
      </CardFooter>
    </Card>
  );
}