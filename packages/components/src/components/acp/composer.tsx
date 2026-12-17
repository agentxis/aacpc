import { ArrowUp, Square } from "lucide-react";

import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { cn } from "../../lib/utils";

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
  placeholder = "输入任务，Enter 发送，Shift+Enter 换行",
}: AcpComposerProps) {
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
          placeholder={placeholder}
          disabled={disabled}
          className="max-h-56 min-h-20 resize-none border-0 bg-transparent px-1 py-1 shadow-none focus-visible:ring-0"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="px-1 text-xs text-muted-foreground">
            {prompting ? "agent 正在响应…" : "输入内容，agent 将流式回复"}
          </span>
          {prompting ? (
            <Button size="icon" variant="outline" onClick={onStop} aria-label="停止">
              <Square data-icon="inline-start" />
            </Button>
          ) : (
            <Button
              size="icon"
              onClick={onSend}
              isDisabled={!canSend}
              aria-label="发送"
            >
              <ArrowUp data-icon="inline-start" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
