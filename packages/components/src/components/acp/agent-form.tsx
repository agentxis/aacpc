import { useEffect, useState } from "react";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Field, FieldGroup, FieldLabel } from "../ui/field";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";

export interface AgentFormValue {
  id?: string;
  name: string;
  description: string;
  command: string;
  args: string;
  env: string;
  installHint: string;
  defaultMode: string;
  defaultModel: string;
}

const EMPTY: AgentFormValue = {
  name: "",
  description: "",
  command: "",
  args: "",
  env: "",
  installHint: "",
  defaultMode: "",
  defaultModel: "",
};

export interface AcpAgentFormProps {
  open: boolean;
  initial?: AgentFormValue | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (value: AgentFormValue) => Promise<void> | void;
}

export function AcpAgentForm({
  open,
  initial,
  onOpenChange,
  onSubmit,
}: AcpAgentFormProps) {
  const [value, setValue] = useState<AgentFormValue>(initial ?? EMPTY);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setValue(initial ?? EMPTY);
  }, [open, initial]);

  const patch = (part: Partial<AgentFormValue>) =>
    setValue((previous) => ({ ...previous, ...part }));

  const submit = async () => {
    if (!value.name.trim() || !value.command.trim()) return;
    setSaving(true);
    try {
      await onSubmit(value);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog isOpen={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>{value.id ? "编辑 Agent" : "添加 Agent"}</DialogTitle>
        <DialogDescription>
          填写启动 ACP agent 的命令；参数按空格拆分，环境变量每行一个 KEY=VALUE。
        </DialogDescription>
      </DialogHeader>

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="agent-name">名称</FieldLabel>
          <Input
            id="agent-name"
            value={value.name}
            onChange={(event) => patch({ name: event.target.value })}
            placeholder="例如：dsh"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-description">说明</FieldLabel>
          <Input
            id="agent-description"
            value={value.description}
            onChange={(event) => patch({ description: event.target.value })}
            placeholder="可选"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-command">命令</FieldLabel>
          <Input
            id="agent-command"
            value={value.command}
            onChange={(event) => patch({ command: event.target.value })}
            placeholder="dsh"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-args">参数</FieldLabel>
          <Input
            id="agent-args"
            value={value.args}
            onChange={(event) => patch({ args: event.target.value })}
            placeholder="acp"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-env">环境变量</FieldLabel>
          <Textarea
            id="agent-env"
            value={value.env}
            onChange={(event) => patch({ env: event.target.value })}
            placeholder={"OPENAI_API_KEY=...\nHTTPS_PROXY=http://127.0.0.1:7890"}
            className="min-h-20 font-mono text-xs"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-default-mode">默认模式</FieldLabel>
          <Input
            id="agent-default-mode"
            value={value.defaultMode}
            onChange={(event) => patch({ defaultMode: event.target.value })}
            placeholder="可选，创建会话时自动设置"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-default-model">默认模型</FieldLabel>
          <Input
            id="agent-default-model"
            value={value.defaultModel}
            onChange={(event) => patch({ defaultModel: event.target.value })}
            placeholder="可选，创建会话时自动设置"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-install">安装提示</FieldLabel>
          <Input
            id="agent-install"
            value={value.installHint}
            onChange={(event) => patch({ installHint: event.target.value })}
            placeholder="可选"
          />
        </Field>
      </FieldGroup>

      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          取消
        </Button>
        <Button onClick={submit} isDisabled={saving || !value.name.trim() || !value.command.trim()}>
          {saving ? "保存中…" : "保存"}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}