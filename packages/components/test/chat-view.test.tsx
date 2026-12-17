import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AcpChatView } from "../src/components/acp/chat-view";

const baseProps = {
  prompting: false,
  onAnswerPermission: vi.fn(),
} as const;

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
});
