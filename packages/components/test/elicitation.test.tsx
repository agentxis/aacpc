import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AcpElicitationCard } from "../src/components/acp/elicitation";

const schema = {
  properties: {
    name: { type: "string", title: "名字" },
    choice: {
      type: "string",
      title: "选项",
      oneOf: [
        { const: "A", title: "选项 A" },
        { const: "B", title: "选项 B" },
      ],
    },
    enabled: { type: "boolean", title: "启用" },
  },
  required: ["name"],
};

describe("AcpElicitationCard", () => {
  it("renders inline and validates required fields before accepting", () => {
    const onReply = vi.fn();
    render(
      <AcpElicitationCard
        request={{ id: "req-1", sessionId: "s1", message: "请补充信息", requestedSchema: schema }}
        onReply={onReply}
      />,
    );
    expect(screen.getByText("需要你的选择")).toBeInTheDocument();
    expect(screen.getByText("请补充信息")).toBeInTheDocument();
    expect(screen.getByLabelText("选项")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    expect(onReply).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("名字 *"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByLabelText("启用"));
    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    expect(onReply).toHaveBeenCalledWith("req-1", "accept", { name: "Ada", enabled: true });
  });

  it("supports cancel and decline actions", () => {
    const onReply = vi.fn();
    render(
      <AcpElicitationCard
        request={{ id: "req-2", sessionId: "s1", message: "选择", requestedSchema: schema }}
        onReply={onReply}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(onReply).toHaveBeenCalledWith("req-2", "cancel");
    fireEvent.click(screen.getByRole("button", { name: "拒绝" }));
    expect(onReply).toHaveBeenCalledWith("req-2", "decline");
  });

  it("renders URL elicitations and accepts after completion", () => {
    const onReply = vi.fn();
    render(
      <AcpElicitationCard
        request={{
          id: "req-3",
          sessionId: "s1",
          message: "请打开链接",
          url: "https://example.com/auth",
        }}
        onReply={onReply}
      />,
    );
    expect(screen.getByRole("link", { name: /打开授权页面/ })).toHaveAttribute(
      "href",
      "https://example.com/auth",
    );
    fireEvent.click(screen.getByRole("button", { name: "我已完成" }));
    expect(onReply).toHaveBeenCalledWith("req-3", "accept");
  });
});
