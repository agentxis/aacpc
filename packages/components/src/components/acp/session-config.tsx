import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { useI18n } from "../../i18n";

export interface SessionConfigChoiceView {
  value: string;
  name: string;
}

export interface SessionConfigOptionView {
  id: string;
  name: string;
  description?: string | null;
  type: "select" | "boolean";
  currentValue: string | boolean;
  options?:
    | SessionConfigChoiceView[]
    | { group: string; name: string; options: SessionConfigChoiceView[] }[];
}

export interface SessionModeView {
  currentModeId: string;
  availableModes: { id: string; name: string; description?: string }[];
}

export interface AcpSessionConfigProps {
  options: SessionConfigOptionView[] | undefined;
  disabled?: boolean;
  onChange: (configId: string, value: string | boolean) => void;
}

export interface AcpSessionConfigHeaderProps {
  configOptions: SessionConfigOptionView[] | undefined;
  modes: SessionModeView | undefined;
  disabled?: boolean;
  modeDisabled?: boolean;
  onConfigChange: (configId: string, value: string | boolean) => void;
  onModeChange: (modeId: string) => void;
}

function flatten(
  options: SessionConfigOptionView["options"],
): SessionConfigChoiceView[] {
  if (!options) return [];
  return options.flatMap((option) =>
    "group" in option ? option.options : [option as SessionConfigChoiceView],
  );
}

export function AcpSessionConfig({
  options,
  disabled = false,
  onChange,
}: AcpSessionConfigProps) {
  const selects = (options ?? []).filter(
    (option) => option.type === "select" && flatten(option.options).length > 0,
  );
  if (selects.length === 0) return null;

  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-1.5"
      data-slot="acp-session-config"
    >
      {selects.map((option) => (
        <Select
          key={option.id}
          selectedKey={String(option.currentValue)}
          onSelectionChange={(key) => onChange(option.id, String(key))}
          isDisabled={disabled}
          aria-label={option.name}
        >
          <SelectTrigger
            size="sm"
            className="w-auto min-w-28 max-w-44"
            aria-label={option.name}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {flatten(option.options).map((choice) => (
              <SelectItem key={choice.value} id={choice.value}>
                {choice.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
    </div>
  );
}

/**
 * 会话头部配置选择器：configOptions 字段存在时以它为权威来源，
 * 仅在没有 configOptions 时回退到 legacy modes。
 */
export function AcpSessionConfigHeader({
  configOptions,
  modes,
  disabled = false,
  modeDisabled = disabled,
  onConfigChange,
  onModeChange,
}: AcpSessionConfigHeaderProps) {
  const { t } = useI18n();
  if (configOptions !== undefined) {
    return (
      <AcpSessionConfig
        options={configOptions}
        disabled={disabled}
        onChange={onConfigChange}
      />
    );
  }
  if (!modes || modes.availableModes.length === 0) return null;
  return (
    <Select
      data-slot="acp-session-mode"
      selectedKey={modes.currentModeId}
      onSelectionChange={(key) => onModeChange(String(key))}
      isDisabled={modeDisabled}
      aria-label={t("acp.chat.mode")}
    >
      <SelectTrigger
        size="sm"
        className="w-40"
        aria-label={t("acp.chat.mode")}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {modes.availableModes.map((mode) => (
          <SelectItem key={mode.id} id={mode.id}>
            {mode.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
