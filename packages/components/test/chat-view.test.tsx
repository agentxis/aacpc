import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AcpChatView } from "../src/components/acp/chat-view";

const baseProps = {
  prompting: false,
  onAnswerPermission: vi.fn(),
} as const;

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

afterEach(() => {
  vi.restoreAllMocks();
  if (originalClipboard) {
    Object.defineProperty(navigator, "clipboard", originalClipboard);
  } else {
    delete (navigator as unknown as { clipboard?: unknown }).clipboard;
  }
});

describe("AcpChatView", () => {
  it("renders the agent timeline without an ACP badge", () => {
    const { container } = render(
      <AcpChatView
        {...baseProps}
        items={[
          { id: "u1", kind: "user", text: "你好" },
          { id: "a1", kind: "agent", text: "回答", streaming: false },
          { id: "n1", kind: "notice", message: "提示内容" },
        ]}
        permissions={[]}
      />,
    );
    expect(screen.getByText("你好")).toBeInTheDocument();
    expect(screen.getByText("回答")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\bACP\b/);
  });

  it("marks scheduled user messages", () => {
    render(
      <AcpChatView
        {...baseProps}
        items={[
          {
            id: "u1",
            kind: "user",
            text: "定时消息",
            scheduleId: "schedule-1",
          },
        ]}
        permissions={[]}
      />,
    );
    expect(screen.getByText("定时消息")).toBeInTheDocument();
    expect(screen.getByText("定时任务")).toBeInTheDocument();
  });

  it("renders permissions and elicitations inline and wires actions", () => {
    const onAnswerPermission = vi.fn();
    const onAnswerElicitation = vi.fn();
    render(
      <AcpChatView
        prompting={false}
        items={[]}
        permissions={[
          {
            id: "p1",
            sessionId: "s1",
            toolCall: { title: "写入文件", kind: "edit" },
            options: [{ optionId: "allow", name: "允许", kind: "allow_once" }],
            createdAt: new Date().toISOString(),
          },
        ]}
        onAnswerPermission={onAnswerPermission}
        elicitations={[
          {
            id: "e1",
            sessionId: "s1",
            message: "请选择",
            requestedSchema: {
              properties: { value: { type: "string", title: "值" } },
              required: ["value"],
            },
          },
        ]}
        onAnswerElicitation={onAnswerElicitation}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "允许" }));
    expect(onAnswerPermission).toHaveBeenCalledWith("p1", "allow");

    fireEvent.change(screen.getByLabelText("值 *"), { target: { value: "ok" } });
    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    expect(onAnswerElicitation).toHaveBeenCalledWith("e1", "accept", { value: "ok" });
  });

  it("shows a copy button only on agent replies and copies the raw markdown", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const text = "# 标题\n\n```ts\nconst value = 1;\n```";
    const { container } = render(
      <AcpChatView
        {...baseProps}
        items={[
          { id: "u1", kind: "user", text: "用户消息" },
          { id: "t1", kind: "thought", text: "思考内容", streaming: false },
          {
            id: "tool1",
            kind: "tool",
            tool: {
              toolCallId: "tc1",
              title: "读取文件",
              kind: "read",
              status: "completed",
              content: [],
            },
          },
          { id: "a1", kind: "agent", text, streaming: false },
        ]}
        permissions={[]}
      />,
    );

    const copyButtons = container.querySelectorAll('[data-slot="acp-copy-button"]');
    expect(copyButtons).toHaveLength(1);
    fireEvent.click(copyButtons[0]!);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(text));
    expect(await screen.findByRole("button", { name: "已复制" })).toBeInTheDocument();
  });
});
