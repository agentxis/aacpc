export interface ToolContent {
  type: string;
  [key: string]: unknown;
}

export interface ToolCallView {
  toolCallId: string;
  title: string;
  name?: string;
  kind: string;
  status: "pending" | "in_progress" | "completed" | "failed";
  content: unknown[];
  locations?: { path: string; line?: number | null }[];
  rawInput?: unknown;
  rawOutput?: unknown;
}

export interface PlanEntryView {
  content: string;
  priority: string;
  status: string;
}

type TimelineItemBase =
  | { kind: "user"; id: string; text: string; scheduleId?: string }
  | { kind: "agent"; id: string; text: string; streaming: boolean }
  | { kind: "thought"; id: string; text: string; streaming: boolean }
  | { kind: "tool"; id: string; tool: ToolCallView }
  | { kind: "plan"; id: string; planId: string; entries: PlanEntryView[] }
  | { kind: "planMarkdown"; id: string; planId: string; text: string }
  | { kind: "notice"; id: string; message: string; severity?: string }
  | { kind: "error"; id: string; message: string; detail?: string };
export interface PermissionOptionView {
  optionId: string;
  name: string;
  kind: string;
}

export interface PendingPermissionView {
  id: string;
  sessionId: string;
  toolCall: { title?: string | null; kind?: string | null };
  options: PermissionOptionView[];
  createdAt: string;
}
export type TimelineItem = TimelineItemBase & { live?: boolean };
