import type {
  ContentBlock,
  PlanEntry,
  ToolCallContent,
  ToolCallUpdate,
} from "@agentclientprotocol/sdk";

import { translate } from "@aacpc/components";
import type { ServerEvent } from "@aacpc/protocol";

export interface ToolCallView {
  toolCallId: string;
  title: string;
  name?: string;
  kind: string;
  status: "pending" | "in_progress" | "completed" | "failed";
  content: ToolCallContent[];
  locations?: { path: string; line?: number | null }[];
  rawInput?: unknown;
  rawOutput?: unknown;
}

type TimelineItemBase =
  | { kind: "user"; id: string; text: string; scheduleId?: string }
  | { kind: "agent"; id: string; text: string; streaming: boolean }
  | { kind: "thought"; id: string; text: string; streaming: boolean }
  | { kind: "tool"; id: string; tool: ToolCallView }
  | { kind: "plan"; id: string; planId: string; entries: PlanEntry[] }
  | { kind: "planMarkdown"; id: string; planId: string; text: string }
  | { kind: "notice"; id: string; message: string; severity?: string }
  | { kind: "error"; id: string; message: string; detail?: string };

export interface NormalizedSession {
  items: TimelineItem[];
  final: boolean;
}

type TextItem = { kind: "agent" | "thought"; id: string; text: string; streaming: boolean };
type ToolItem = { kind: "tool"; id: string; tool: ToolCallView; live?: boolean };
type PlanItem =
  | { kind: "plan"; id: string; planId: string; entries: PlanEntry[]; live?: boolean }
  | { kind: "planMarkdown"; id: string; planId: string; text: string; live?: boolean };

export function normalizeEvents(
  events: ServerEvent[],
  liveAfterSeq = Number.POSITIVE_INFINITY,
): NormalizedSession {
  const items: TimelineItem[] = [];
  // 用 Map 索引避免 O(n²) 的 find；tool/message/plan 均按业务键定位。
  const textItems = new Map<string, TextItem>();
  const toolItems = new Map<string, ToolItem>();
  const planItems = new Map<string, PlanItem>();
  let activeAgentId: string | null = null;
  let activeThoughtId: string | null = null;
  let final = false;
  let currentLive = false;

  const push = <T extends TimelineItem>(item: T): T => {
    if (currentLive) item.live = true;
    items.push(item);
    if (item.kind === "agent" || item.kind === "thought") {
      textItems.set(item.kind + ":" + item.id, item);
    } else if (item.kind === "tool") {
      toolItems.set(item.tool.toolCallId, item);
    } else if (item.kind === "plan" || item.kind === "planMarkdown") {
      planItems.set(item.planId, item);
    }
    return item;
  };

  const removePlan = (planId: string) => {
    const existing = planItems.get(planId);
    if (!existing) return;
    const index = items.indexOf(existing);
    if (index >= 0) items.splice(index, 1);
    planItems.delete(planId);
  };

  const appendText = (
    kind: "agent" | "thought",
    id: string,
    text: string,
  ): TimelineItem => {
    const existing = textItems.get(kind + ":" + id);
    if (existing) {
      existing.text += text;
      if (currentLive) (existing as TimelineItem).live = true;
      return existing;
    }
    return push({ kind, id, text, streaming: true });
  };

  for (const event of events) {
    currentLive = event.seq > liveAfterSeq;
    switch (event.type) {
      case "user.prompt": {
        for (const block of event.blocks) {
          push({
            kind: "user",
            id: `user-${event.promptId}`,
            text: block.text,
            ...(event.scheduleId ? { scheduleId: event.scheduleId } : {}),
          });
        }
        activeAgentId = null;
        activeThoughtId = null;
        break;
      }
      case "session.turn": {
        if (event.phase === "start") {
          activeAgentId = null;
          activeThoughtId = null;
          final = false;
        } else {
          final = true;
          for (const item of items) {
            if (item.kind === "agent" || item.kind === "thought") item.streaming = false;
          }
        }
        break;
      }
      case "session.error": {
        push({
          kind: "error",
          id: `error-${event.seq}`,
          message: event.message,
          detail: event.detail,
        });
        final = true;
        break;
      }
      case "session.update": {
        const update = event.update;
        switch (update.sessionUpdate) {
          case "user_message_chunk":
            // The prompt is persisted as user.prompt; agent echoes are ignored.
            break;
          case "agent_message_chunk": {
            const text = textOf(update.content);
            if (!text) break;
            const id: string = update.messageId ?? activeAgentId ?? `agent-${event.seq}`;
            activeAgentId = id;
            appendText("agent", id, text);
            break;
          }
          case "agent_thought_chunk": {
            const text = textOf(update.content);
            if (!text) break;
            const id: string = update.messageId ?? activeThoughtId ?? `thought-${event.seq}`;
            activeThoughtId = id;
            appendText("thought", id, text);
            break;
          }
          case "tool_call": {
            const tool = toToolView(update);
            const existing = toolItems.get(tool.toolCallId);
            if (existing) {
              existing.tool = mergeTool(existing.tool, update);
              if (currentLive) existing.live = true;
            } else {
              push({ kind: "tool", id: `tool-${tool.toolCallId}`, tool });
            }
            activeAgentId = null;
            activeThoughtId = null;
            break;
          }
          case "tool_call_update": {
            const existing = toolItems.get(update.toolCallId);
            if (existing) {
              existing.tool = mergeTool(existing.tool, update);
              if (currentLive) existing.live = true;
            } else {
              const tool = mergeTool(emptyTool(update.toolCallId), update);
              push({ kind: "tool", id: `tool-${tool.toolCallId}`, tool });
            }
            break;
          }
          case "plan": {
            const planId = `plan-${event.seq}`;
            push({ kind: "plan", id: planId, planId, entries: update.entries });
            activeAgentId = null;
            activeThoughtId = null;
            break;
          }
          case "plan_update": {
            const plan = update.plan;
            if (plan.type === "items") {
              const existing = planItems.get(plan.planId);
              if (existing && existing.kind === "plan") {
                existing.entries = plan.entries;
                if (currentLive) (existing as TimelineItem).live = true;
              } else {
                removePlan(plan.planId);
                push({
                  kind: "plan",
                  id: `plan-${plan.planId}`,
                  planId: plan.planId,
                  entries: plan.entries,
                });
              }
            } else if (plan.type === "markdown") {
              const existing = planItems.get(plan.planId);
              if (existing && existing.kind === "planMarkdown") {
                existing.text = plan.content;
                if (currentLive) (existing as TimelineItem).live = true;
              } else {
                removePlan(plan.planId);
                push({
                  kind: "planMarkdown",
                  id: `plan-${plan.planId}`,
                  planId: plan.planId,
                  text: plan.content,
                });
              }
            }
            break;
          }
          case "plan_removed": {
            removePlan(update.planId);
            break;
          }
          case "notice": {
            const message =
              (update as unknown as { message?: string }).message ??
              (update as unknown as { text?: string }).text ??
              translate("acp.chat.notice");
            push({
              kind: "notice",
              id: `notice-${event.seq}`,
              message,
              severity: (update as unknown as { severity?: string }).severity,
            });
            break;
          }
          case "available_commands_update":
          case "current_mode_update":
          case "config_option_update":
          case "session_info_update":
          case "usage_update":
          case "compaction_update":
          case "subagent_update":
          case "session_message":
          case "session_message_chunk":
            break;
          default:
            break;
        }
        break;
      }
      default:
        break;
    }
  }

  return { items, final };
}

function textOf(block: ContentBlock | undefined): string {
  if (!block) return "";
  if (block.type === "text") return block.text;
  if (block.type === "resource_link") {
    return block.title ? `[${block.title}](${block.uri})` : `[${block.uri}](${block.uri})`;
  }
  if (block.type === "image") return "\n\n![image]\n\n";
  if (block.type === "audio") return "\n\n[audio]\n\n";
  return "";
}

function emptyTool(toolCallId: string): ToolCallView {
  return {
    toolCallId,
    title: translate("acp.chat.toolCall"),
    kind: "other",
    status: "pending",
    content: [],
  };
}

function toToolView(tool: {
  toolCallId: string;
  title?: string;
  name?: string | null;
  kind?: string;
  status?: string;
  content?: ToolCallContent[] | null;
  locations?: { path: string; line?: number | null }[] | null;
  rawInput?: unknown;
  rawOutput?: unknown;
}): ToolCallView {
  return {
    toolCallId: tool.toolCallId,
    title: tool.title ?? translate("acp.chat.toolCall"),
    name: tool.name ?? undefined,
    kind: tool.kind ?? "other",
    status: normalizeStatus(tool.status ?? "pending"),
    content: tool.content ?? [],
    locations: tool.locations ?? undefined,
    rawInput: tool.rawInput,
    rawOutput: tool.rawOutput,
  };
}

function mergeTool(existing: ToolCallView, update: ToolCallUpdate): ToolCallView {
  return {
    ...existing,
    title: update.title ?? existing.title,
    name: update.name ?? existing.name,
    kind: update.kind ?? existing.kind,
    status: normalizeStatus(update.status ?? existing.status),
    content: update.content ?? existing.content,
    locations: update.locations ?? existing.locations,
    rawInput: update.rawInput ?? existing.rawInput,
    rawOutput: update.rawOutput ?? existing.rawOutput,
  };
}

function normalizeStatus(status: string): ToolCallView["status"] {
  if (status === "in_progress" || status === "completed" || status === "failed") {
    return status;
  }
  return "pending";
}
export type TimelineItem = TimelineItemBase & { live?: boolean };
