import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";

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

export interface AcpSessionConfigProps {
  options: SessionConfigOptionView[] | undefined;
  disabled?: boolean;
  onChange: (configId: string, value: string | boolean) => void;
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
    <div className="flex flex-wrap items-center gap-1.5">
      {selects.map((option) => (
        <Select
          key={option.id}
          selectedKey={String(option.currentValue)}
          onSelectionChange={(key) => onChange(option.id, String(key))}
          isDisabled={disabled}
        >
          <SelectTrigger
            size="sm"
            className="w-auto min-w-36 max-w-56"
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