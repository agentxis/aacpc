import { ArrowUp, Square } from "lucide-react";

import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { cn } from "../../lib/utils";
import { useI18n } from "../../i18n";

export interface AcpComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  prompting: boolean;
  disabled?: boolean;
  placeholder?: string;
}

export function AcpComposer({
  value,
  onChange,
  onSend,
  onStop,
  prompting,
  disabled = false,
  placeholder,
}: AcpComposerProps) {
  const { t } = useI18n();
  const canSend = value.trim().length > 0 && !disabled && !prompting;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-4">
      <div
        className={cn(
          "flex flex-col gap-2 rounded-2xl border bg-card p-3 shadow-sm transition-colors",
          "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30",
        )}
      >
        <Textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (canSend) onSend();
            }
          }}
          placeholder={placeholder ?? t("acp.composer.placeholder")}
          disabled={disabled}
          className="max-h-56 min-h-20 resize-none border-0 bg-transparent px-1 py-1 shadow-none focus-visible:ring-0"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="px-1 text-xs text-muted-foreground">
            {prompting ? t("acp.composer.prompting") : t("acp.composer.hint")}
          </span>
          {prompting ? (
            <Button size="icon" variant="outline" onClick={onStop} aria-label={t("common.stop")}>
              <Square data-icon="inline-start" />
            </Button>
          ) : (
            <Button
              size="icon"
              onClick={onSend}
              isDisabled={!canSend}
              aria-label={t("common.send")}
            >
              <ArrowUp data-icon="inline-start" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
