import { describe, expect, it } from "vitest";

import type { ServerEvent, ServerEventInput } from "@aacpc/protocol";
import { normalizeEvents } from "../src/lib/timeline";

function ev(seq: number, event: ServerEventInput): ServerEvent {
  return { ...event, seq, at: new Date(2026, 0, 1).toISOString() } as ServerEvent;
}

describe("normalizeEvents", () => {
  it("merges agent chunks by messageId", () => {
    const events: ServerEvent[] = [
      ev(1, {
        type: "session.update",
        sessionId: "s",
        update: {
          sessionUpdate: "agent_message_chunk",
          messageId: "m1",
          content: { type: "text", text: "he" },
        },
      }),
      ev(2, {
        type: "session.update",
        sessionId: "s",
        update: {
          sessionUpdate: "agent_message_chunk",
          messageId: "m1",
          content: { type: "text", text: "llo" },
        },
      }),
    ];

    const { items } = normalizeEvents(events);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "agent", text: "hello" });
  });

  it("merges tool_call updates and status", () => {
    const events: ServerEvent[] = [
      ev(1, {
        type: "session.update",
        sessionId: "s",
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "t1",
          title: "read file",
          kind: "read",
          status: "pending",
        },
      }),
      ev(2, {
        type: "session.update",
        sessionId: "s",
        update: {
          sessionUpdate: "tool_call_update",
          toolCallId: "t1",
          status: "completed",
          content: [
            { type: "content", content: { type: "text", text: "done" } },
          ],
        },
      }),
    ];

    const { items } = normalizeEvents(events);
    const tool = items.find((item) => item.kind === "tool");
    expect(tool).toMatchObject({ kind: "tool" });
    if (tool?.kind === "tool") {
      expect(tool.tool.status).toBe("completed");
      expect(tool.tool.content).toHaveLength(1);
    }
  });

  it("renders user.prompt and ignores agent echo", () => {
    const events: ServerEvent[] = [
      ev(1, {
        type: "user.prompt",
        sessionId: "s",
        promptId: "p1",
        blocks: [{ type: "text", text: "hi" }],
      }),
      ev(2, {
        type: "session.update",
        sessionId: "s",
        update: {
          sessionUpdate: "user_message_chunk",
          messageId: "echo",
          content: { type: "text", text: "hi" },
        },
      }),
    ];

    const { items } = normalizeEvents(events);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "user", text: "hi" });
  });

  it("keeps the schedule id on scheduled user prompts", () => {
    const events: ServerEvent[] = [
      ev(1, {
        type: "user.prompt",
        sessionId: "s",
        promptId: "p2",
        blocks: [{ type: "text", text: "[SCHEDULE REMINDER]" }],
        source: "schedule",
        scheduleId: "schedule-1",
      }),
    ];

    const { items } = normalizeEvents(events);
    expect(items[0]).toMatchObject({
      kind: "user",
      text: "[SCHEDULE REMINDER]",
      scheduleId: "schedule-1",
    });
  });
});
