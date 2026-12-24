import {
  Brain,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  Globe,
  Loader2,
  Pencil,
  Search,
  Terminal,
  Trash2,
  Wrench,
  XCircle,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Bubble, BubbleContent } from "../ui/bubble";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockHeader,
  CodeBlockTitle,
} from "../ui/code-block";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "../ui/empty";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "../ui/item";
import { Message, MessageContent, MessageFooter } from "../ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "../ui/message-scroller";
import { Progress, ProgressLabel, ProgressValue } from "../ui/progress";
import { Spinner } from "../ui/spinner";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "../ui/trace";
import { cn } from "../../lib/utils";
import { useI18n } from "../../i18n";
import { AcpElicitationCard, type ElicitationRequestView } from "./elicitation";
import { AcpCopyButton } from "./copy-button";
import { AcpMarkdown } from "./markdown";
import type {
  PendingPermissionView,
  PlanEntryView,
  TimelineItem,
  ToolCallView,
} from "./types";

export interface AcpChatViewProps {
  items: TimelineItem[];
  permissions: PendingPermissionView[];
  elicitations?: ElicitationRequestView[];
  prompting: boolean;
  showThoughts?: boolean;
  defaultToolExpanded?: boolean;
  /** 是否还有更早的历史事件可加载。 */
  hasMore?: boolean;
  loadingOlder?: boolean;
  onLoadOlder?: () => void;
  onAnswerPermission: (requestId: string, optionId: string | null) => void;
  onAnswerElicitation?: (
    requestId: string,
    action: "accept" | "decline" | "cancel",
    content?: Record<string, unknown>,
  ) => void;
}

export function AcpChatView({
  items,
  permissions,
  elicitations = [],
  prompting,
  showThoughts = true,
  defaultToolExpanded = false,
  hasMore = false,
  loadingOlder = false,
  onLoadOlder,
  onAnswerPermission,
  onAnswerElicitation,
}: AcpChatViewProps) {
  const { t } = useI18n();
  const visibleItems = showThoughts
    ? items
    : items.filter((item) => item.kind !== "thought");
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller>
        <MessageScrollerViewport
          onScroll={(event) => {
            if (!hasMore || loadingOlder) return;
            if (event.currentTarget.scrollTop <= 80) onLoadOlder?.();
          }}
        >
          <MessageScrollerContent className="mx-auto w-full max-w-3xl px-4 py-6">
            {loadingOlder ? (
              <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Spinner className="size-3" />
                {t("acp.chat.loadingOlder")}
              </div>
            ) : null}
            {items.length === 0 && !prompting ? (
              <Empty className="border-0">
                <EmptyHeader>
                  <EmptyTitle>{t("acp.chat.emptyTitle")}</EmptyTitle>
                  <EmptyDescription>{t("acp.chat.emptyDescription")}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : null}

            {visibleItems.map((item) => (
              <MessageScrollerItem
                key={item.id}
                messageId={item.id}
                scrollAnchor={item.kind === "user"}
              >
                <TimelineRow
                  item={item}
                  defaultToolExpanded={defaultToolExpanded}
                  animate={item.live ?? false}
                />
              </MessageScrollerItem>
            ))}

            {permissions.map((permission) => (
              <MessageScrollerItem
                key={permission.id}
                messageId={"permission-" + permission.id}
              >
                <PermissionRow
                  permission={permission}
                  onAnswer={onAnswerPermission}
                />
              </MessageScrollerItem>
            ))}

            {elicitations.map((elicitation) => (
              <MessageScrollerItem
                key={"elicitation-" + elicitation.id}
                messageId={"elicitation-" + elicitation.id}
              >
                <Message align="start">
                  <MessageContent>
                    <AcpElicitationCard
                      request={elicitation}
                      onReply={onAnswerElicitation ?? (() => undefined)}
                    />
                  </MessageContent>
                </Message>
              </MessageScrollerItem>
            ))}

            {prompting ? (
              <MessageScrollerItem messageId="acp-running">
                <div className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
                  <Spinner className="size-4" />
                  {t("acp.chat.processing")}
                </div>
              </MessageScrollerItem>
            ) : null}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}

function TimelineRow({
  item,
  defaultToolExpanded,
  animate,
}: {
  item: TimelineItem;
  defaultToolExpanded: boolean;
  animate: boolean;
}) {
  const { t } = useI18n();
  switch (item.kind) {
    case "user":
      return (
        <Message align="end">
          <MessageContent>
            {item.scheduleId ? (
              <div className="mb-1 flex justify-end">
                <Badge variant="secondary" className="gap-1">
                  <Clock className="size-3" />
                  {t("acp.chat.scheduled")}
                </Badge>
              </div>
            ) : null}
            <Bubble align="end" variant="default">
              <BubbleContent>{item.text}</BubbleContent>
            </Bubble>
          </MessageContent>
        </Message>
      );
    case "agent":
      return <AgentMessage item={item} animate={animate} />;
    case "thought":
      return (
        <Message align="start">
          <MessageContent>
            <Trace>
              <TraceCollapsible defaultExpanded={false}>
                <TraceCollapsibleTrigger>
                  <TraceLine>
                    <TraceIcon>
                      <Brain />
                    </TraceIcon>
                    <TraceTitle>{t("acp.chat.thought")}</TraceTitle>
                    <TraceDescription>
                      {t("acp.chat.thoughtChars", { count: item.text.length })}
                    </TraceDescription>
                  </TraceLine>
                </TraceCollapsibleTrigger>
                <TraceCollapsibleContent>
                  <AcpMarkdown streaming={item.streaming} animate={animate}>
                    {item.text}
                  </AcpMarkdown>
                </TraceCollapsibleContent>
              </TraceCollapsible>
            </Trace>
          </MessageContent>
        </Message>
      );
    case "tool":
      return (
        <ToolRow tool={item.tool} defaultExpanded={defaultToolExpanded} />
      );
    case "plan":
      return (
        <Message align="start">
          <MessageContent>
            <PlanCard entries={item.entries} />
          </MessageContent>
        </Message>
      );
    case "planMarkdown":
      return (
        <Message align="start">
          <MessageContent>
            <Card>
              <CardHeader>
                <CardTitle>{t("acp.chat.plan")}</CardTitle>
              </CardHeader>
              <CardContent>
                <AcpMarkdown>{item.text}</AcpMarkdown>
              </CardContent>
            </Card>
          </MessageContent>
        </Message>
      );
    case "notice":
      return (
        <Message align="start">
          <MessageContent>
            <Alert>
              <AlertTitle>
                {item.severity === "error" ? t("acp.chat.error") : t("acp.chat.notice")}
              </AlertTitle>
              <AlertDescription>{item.message}</AlertDescription>
            </Alert>
          </MessageContent>
        </Message>
      );
    case "error":
      return (
        <Message align="start">
          <MessageContent>
            <Alert variant="destructive">
              <AlertTitle>{t("acp.chat.runError")}</AlertTitle>
              <AlertDescription>
                <div>{item.message}</div>
                {item.detail ? (
                  <pre className="mt-2 max-h-48 overflow-auto text-xs whitespace-pre-wrap">
                    {item.detail}
                  </pre>
                ) : null}
              </AlertDescription>
            </Alert>
          </MessageContent>
        </Message>
      );
    default:
      return null;
  }
}

function AgentMessage({
  item,
  animate,
}: {
  item: Extract<TimelineItem, { kind: "agent" }>;
  animate: boolean;
}) {
  return (
    <Message align="start">
      <MessageContent>
        <Bubble align="start" variant="muted">
          <BubbleContent>
            <AcpMarkdown streaming={item.streaming} animate={animate}>
              {item.text}
            </AcpMarkdown>
          </BubbleContent>
        </Bubble>
        <MessageFooter>
          <AcpCopyButton text={item.text} />
        </MessageFooter>
      </MessageContent>
    </Message>
  );
}

function ToolRow({
  tool,
  defaultExpanded,
}: {
  tool: ToolCallView;
  defaultExpanded: boolean;
}) {
  const { t } = useI18n();
  const Icon = toolIcon(tool.kind);
  const status = traceStatus(tool.status);
  const hasDetail = tool.content.length > 0 || Boolean(tool.rawOutput);
  const header = (
    <TraceLine status={status}>
      <TraceIcon>
        <Icon />
      </TraceIcon>
      <TraceTitle>{tool.title}</TraceTitle>
      <TraceDescription>
        {statusKey(tool.status) ? t(statusKey(tool.status)) : ""}
      </TraceDescription>
    </TraceLine>
  );

  return (
    <Message align="start">
      <MessageContent>
        <Trace>
          {hasDetail ? (
            <TraceCollapsible defaultExpanded={defaultExpanded}>
              <TraceCollapsibleTrigger>{header}</TraceCollapsibleTrigger>
              <TraceCollapsibleContent>
                <ToolContent tool={tool} />
              </TraceCollapsibleContent>
            </TraceCollapsible>
          ) : (
            header
          )}
        </Trace>
      </MessageContent>
    </Message>
  );
}

function ToolContent({ tool }: { tool: ToolCallView }) {
  if (tool.content.length === 0) {
    return (
      <CodeBlock size="sm">
        <CodeBlockHeader>
          <CodeBlockTitle>{tool.name ?? tool.kind}</CodeBlockTitle>
        </CodeBlockHeader>
        <CodeBlockContent>
          {JSON.stringify(tool.rawOutput ?? {}, null, 2)}
        </CodeBlockContent>
      </CodeBlock>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {tool.content.map((raw, index) => {
        const content = raw as {
          type: string;
          content?: { type: string; text?: string };
          path?: string;
          oldText?: string | null;
          newText?: string;
          terminalId?: string;
        };
        if (content.type === "diff") {
          return <DiffView key={index} content={content} />;
        }
        if (content.type === "terminal") {
          return (
            <div
              key={index}
              className="rounded-lg border bg-muted/30 px-3 py-2 font-mono text-xs"
            >
              {"terminal: " + content.terminalId}
            </div>
          );
        }
        if (content.type === "content" && content.content?.type === "text") {
          return <AcpMarkdown key={index}>{content.content.text ?? ""}</AcpMarkdown>;
        }
        return null;
      })}
    </div>
  );
}

function DiffView({
  content,
}: {
  content: { path?: string; oldText?: string | null; newText?: string };
}) {
  const oldLines = (content.oldText ?? "").split("\n");
  const newLines = (content.newText ?? "").split("\n");
  return (
    <CodeBlock size="sm">
      <CodeBlockHeader>
        <CodeBlockTitle>{content.path ?? "diff"}</CodeBlockTitle>
        <Badge variant="secondary">
          {"+" + newLines.length + " / -" + oldLines.length}
        </Badge>
      </CodeBlockHeader>
      <CodeBlockContent>
        {[
          ...oldLines.map((line) => "- " + line),
          ...newLines.map((line) => "+ " + line),
        ].join("\n")}
      </CodeBlockContent>
    </CodeBlock>
  );
}

function PlanCard({ entries }: { entries: PlanEntryView[] }) {
  const { t } = useI18n();
  const done = entries.filter((entry) => entry.status === "completed").length;
  const percent = entries.length
    ? Math.round((done / entries.length) * 100)
    : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("acp.chat.plan")}</CardTitle>
        <Badge variant="secondary">
          {done + "/" + entries.length}
        </Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Progress value={percent}>
          <ProgressLabel>{t("acp.chat.progress")}</ProgressLabel>
          <ProgressValue />
        </Progress>
        <div className="flex flex-col gap-1.5">
          {entries.map((entry, index) => (
            <div key={index} className="flex items-start gap-2 text-sm">
              <PlanStatusIcon status={entry.status} />
              <span
                className={cn(
                  "min-w-0 flex-1",
                  entry.status === "completed" &&
                    "text-muted-foreground line-through",
                )}
              >
                {entry.content}
              </span>
              <Badge variant="outline">{entry.priority}</Badge>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function PlanStatusIcon({ status }: { status: string }) {
  if (status === "completed") {
    return <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />;
  }
  if (status === "in_progress") {
    return <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />;
  }
  if (status === "failed") {
    return <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />;
  }
  return <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />;
}

function PermissionRow({
  permission,
  onAnswer,
}: {
  permission: PendingPermissionView;
  onAnswer: (requestId: string, optionId: string | null) => void;
}) {
  const { t } = useI18n();
  return (
    <Message align="start">
      <MessageContent>
        <Item className="border bg-card">
          <ItemMedia variant="icon">
            <Wrench />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>
              {t("acp.chat.confirm", {
                title: permission.toolCall.title ?? t("acp.chat.toolCall"),
              })}
            </ItemTitle>
            <ItemDescription>
              {t("acp.chat.confirmHint", { kind: permission.toolCall.kind ?? "other" })}
            </ItemDescription>
          </ItemContent>
          <ItemActions className="flex-wrap">
            {permission.options.map((option) => (
              <Button
                key={option.optionId}
                size="sm"
                variant={option.kind.startsWith("allow") ? "default" : "outline"}
                onClick={() => onAnswer(permission.id, option.optionId)}
              >
                {option.name}
              </Button>
            ))}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onAnswer(permission.id, null)}
            >
              {t("common.cancel")}
            </Button>
          </ItemActions>
        </Item>
      </MessageContent>
    </Message>
  );
}

function toolIcon(kind: string) {
  switch (kind) {
    case "read":
      return FileText;
    case "edit":
      return Pencil;
    case "delete":
      return Trash2;
    case "move":
      return Wrench;
    case "search":
      return Search;
    case "execute":
      return Terminal;
    case "fetch":
      return Globe;
    case "think":
      return Brain;
    default:
      return Wrench;
  }
}

function traceStatus(
  status: ToolCallView["status"],
): "running" | "error" | "pending" | undefined {
  if (status === "in_progress") return "running";
  if (status === "failed") return "error";
  if (status === "pending") return "pending";
  return undefined;
}

function statusKey(status: ToolCallView["status"]): string {
  switch (status) {
    case "pending":
      return "acp.chat.status.pending";
    case "in_progress":
      return "acp.chat.status.inProgress";
    case "completed":
      return "acp.chat.status.completed";
    case "failed":
      return "acp.chat.status.failed";
    default:
      return "";
  }
}
