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

  it("submits multi-select array items.anyOf as a string array", () => {
    const onReply = vi.fn();
    render(
      <AcpElicitationCard
        request={{
          id: "req-4",
          sessionId: "s1",
          message: "多选",
          requestedSchema: {
            properties: {
              question_0: {
                type: "array",
                title: "多选",
                items: {
                  anyOf: [
                    { const: "A", title: "选项 A" },
                    { const: "B", title: "选项 B" },
                    { const: "C", title: "选项 C" },
                  ],
                },
              },
              question_0_custom: {
                type: "string",
                title: "Other",
                description: "Type your own answer instead of choosing an option above (optional).",
              },
            },
          },
        }}
        onReply={onReply}
      />,
    );

    expect(screen.getByRole("checkbox", { name: "选项 A" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "选项 A" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "选项 C" }));
    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    expect(onReply).toHaveBeenCalledWith("req-4", "accept", {
      question_0: ["A", "C"],
    });
  });

  it("supports array items.enum with enumNames and custom answers", () => {
    const onReply = vi.fn();
    render(
      <AcpElicitationCard
        request={{
          id: "req-5",
          sessionId: "s1",
          message: "多选",
          requestedSchema: {
            properties: {
              question_0: {
                type: "array",
                title: "多选",
                items: { enum: ["A", "B"], enumNames: ["选项 A", "选项 B"] },
              },
              question_0_custom: { type: "string", title: "Other" },
            },
          },
        }}
        onReply={onReply}
      />,
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "选项 B" }));
    fireEvent.change(screen.getByLabelText("Other"), { target: { value: "自定义" } });
    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    expect(onReply).toHaveBeenCalledWith("req-5", "accept", {
      question_0: ["B"],
      question_0_custom: "自定义",
    });
  });

  it("treats empty arrays as missing for required fields", () => {
    const onReply = vi.fn();
    render(
      <AcpElicitationCard
        request={{
          id: "req-6",
          sessionId: "s1",
          message: "多选",
          requestedSchema: {
            properties: {
              question_0: {
                type: "array",
                title: "多选",
                items: { anyOf: [{ const: "A", title: "选项 A" }] },
              },
              name: { type: "string", title: "名字" },
            },
            required: ["question_0", "name"],
          },
        }}
        onReply={onReply}
      />,
    );

    fireEvent.change(screen.getByLabelText("名字 *"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    expect(onReply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox", { name: "选项 A" }));
    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    expect(onReply).toHaveBeenCalledWith("req-6", "accept", {
      question_0: ["A"],
      name: "Ada",
    });
  });

  it("omits empty arrays from submitted content", () => {
    const onReply = vi.fn();
    render(
      <AcpElicitationCard
        request={{
          id: "req-7",
          sessionId: "s1",
          message: "多选",
          requestedSchema: {
            properties: {
              name: { type: "string", title: "名字" },
              tags: {
                type: "array",
                title: "标签",
                default: [],
                items: { anyOf: [{ const: "A", title: "选项 A" }] },
              },
            },
            required: ["name"],
          },
        }}
        onReply={onReply}
      />,
    );

    fireEvent.change(screen.getByLabelText("名字 *"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    expect(onReply).toHaveBeenCalledWith("req-7", "accept", { name: "Ada" });
  });

  it("pre-selects array defaults", () => {
    const onReply = vi.fn();
    render(
      <AcpElicitationCard
        request={{
          id: "req-8",
          sessionId: "s1",
          message: "多选",
          requestedSchema: {
            properties: {
              question_0: {
                type: "array",
                title: "多选",
                default: ["B"],
                items: {
                  anyOf: [
                    { const: "A", title: "选项 A" },
                    { const: "B", title: "选项 B" },
                  ],
                },
              },
            },
          },
        }}
        onReply={onReply}
      />,
    );

    expect(screen.getByRole("checkbox", { name: "选项 B" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    expect(onReply).toHaveBeenCalledWith("req-8", "accept", { question_0: ["B"] });
  });
});
