import { useEffect, useState } from "react";

import { Button } from "../ui/button";
import { useI18n } from "../../i18n";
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
  const { t } = useI18n();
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
        <DialogTitle>
          {value.id ? t("acp.agentForm.editTitle") : t("acp.agentForm.addTitle")}
        </DialogTitle>
        <DialogDescription>{t("acp.agentForm.intro")}</DialogDescription>
      </DialogHeader>

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="agent-name">{t("acp.agentForm.name")}</FieldLabel>
          <Input
            id="agent-name"
            value={value.name}
            onChange={(event) => patch({ name: event.target.value })}
            placeholder={t("acp.agentForm.namePlaceholder")}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-description">
            {t("acp.agentForm.description")}
          </FieldLabel>
          <Input
            id="agent-description"
            value={value.description}
            onChange={(event) => patch({ description: event.target.value })}
            placeholder={t("common.optional")}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-command">{t("acp.agentForm.command")}</FieldLabel>
          <Input
            id="agent-command"
            dir="ltr"
            value={value.command}
            onChange={(event) => patch({ command: event.target.value })}
            placeholder="dsh"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-args">{t("acp.agentForm.args")}</FieldLabel>
          <Input
            id="agent-args"
            dir="ltr"
            value={value.args}
            onChange={(event) => patch({ args: event.target.value })}
            placeholder="acp"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-env">{t("acp.agentForm.env")}</FieldLabel>
          <Textarea
            id="agent-env"
            dir="ltr"
            value={value.env}
            onChange={(event) => patch({ env: event.target.value })}
            placeholder={"OPENAI_API_KEY=...\nHTTPS_PROXY=http://127.0.0.1:7890"}
            className="min-h-20 font-mono text-xs"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-default-mode">
            {t("acp.agentForm.defaultMode")}
          </FieldLabel>
          <Input
            id="agent-default-mode"
            value={value.defaultMode}
            onChange={(event) => patch({ defaultMode: event.target.value })}
            placeholder={t("acp.agentForm.defaultPlaceholder")}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-default-model">
            {t("acp.agentForm.defaultModel")}
          </FieldLabel>
          <Input
            id="agent-default-model"
            value={value.defaultModel}
            onChange={(event) => patch({ defaultModel: event.target.value })}
            placeholder={t("acp.agentForm.defaultPlaceholder")}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="agent-install">
            {t("acp.agentForm.installHint")}
          </FieldLabel>
          <Input
            id="agent-install"
            value={value.installHint}
            onChange={(event) => patch({ installHint: event.target.value })}
            placeholder={t("common.optional")}
          />
        </Field>
      </FieldGroup>

      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("common.cancel")}
        </Button>
        <Button onClick={submit} isDisabled={saving || !value.name.trim() || !value.command.trim()}>
          {saving ? t("common.saving") : t("common.save")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
