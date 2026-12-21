import { useEffect, useState } from "react";
import { FolderOpen } from "lucide-react";

import { AcpCwdPicker, useI18n } from "@aacpc/components";
import { Button } from "@aacpc/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@aacpc/components/ui/dialog";
import { Field, FieldLabel } from "@aacpc/components/ui/field";
import { Input } from "@aacpc/components/ui/input";

import { api } from "@/lib/api";

export interface WorkspaceDialogProps {
  open: boolean;
  mode: "create" | "rename";
  initialPath?: string;
  initialName?: string;
  onOpenChange: (open: boolean) => void;
  onSubmit: (path: string, name: string) => Promise<void> | void;
}

export function WorkspaceDialog({
  open,
  mode,
  initialPath = "",
  initialName = "",
  onOpenChange,
  onSubmit,
}: WorkspaceDialogProps) {
  const { t } = useI18n();
  const [path, setPath] = useState(initialPath);
  const [name, setName] = useState(initialName);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPath(initialPath);
    setName(initialName);
  }, [open, initialPath, initialName]);

  const submit = async () => {
    if (!path.trim()) return;
    setSaving(true);
    try {
      await onSubmit(path.trim(), name.trim());
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog isOpen={open} onOpenChange={onOpenChange}>
        <DialogHeader>
          <DialogTitle>
            {mode === "create"
              ? t("workspaceDialog.createTitle")
              : t("workspaceDialog.renameTitle")}
          </DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? t("workspaceDialog.createDescription")
              : t("workspaceDialog.renameDescription")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {mode === "create" ? (
            <Field>
              <FieldLabel>{t("workspaceDialog.directory")}</FieldLabel>
              <div className="flex gap-2">
                <Input
                  dir="ltr"
                  value={path}
                  onChange={(event) => setPath(event.target.value)}
                  placeholder="~/workspace/project"
                  className="font-mono text-xs"
                />
                <Button variant="outline" onClick={() => setPickerOpen(true)}>
                  <FolderOpen data-icon="inline-start" />
                  {t("common.browse")}
                </Button>
              </div>
            </Field>
          ) : (
            <div
              dir="ltr"
              className="rounded-lg border bg-muted/30 px-3 py-2 font-mono text-xs text-muted-foreground"
            >
              {path}
            </div>
          )}

          <Field>
            <FieldLabel>{t("workspaceDialog.name")}</FieldLabel>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("workspaceDialog.namePlaceholder")}
              onKeyDown={(event) => {
                if (event.key === "Enter") void submit();
              }}
            />
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => void submit()}
            isDisabled={saving || !path.trim()}
          >
            {saving ? t("common.saving") : t("common.save")}
          </Button>
        </DialogFooter>
      </Dialog>

      <AcpCwdPicker
        open={pickerOpen}
        value={path || "~"}
        onOpenChange={setPickerOpen}
        onChange={setPath}
        loadDirs={api.dirs}
      />
    </>
  );
}