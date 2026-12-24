import { useId, useState } from "react";
import { ExternalLink, MessageCircleQuestion } from "lucide-react";

import { useI18n } from "../../i18n";

import { Button } from "../ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "../ui/card";
import { Checkbox } from "../ui/checkbox";
import { Field, FieldLabel, FieldTitle } from "../ui/field";
import { Input } from "../ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";

export interface ElicitationSchemaProperty {
  type?: string;
  title?: string;
  description?: string;
  enum?: string[];
  enumNames?: string[];
  oneOf?: { const: string; title: string }[];
  items?: {
    type?: string;
    anyOf?: { const: string; title?: string }[];
    oneOf?: { const: string; title?: string }[];
    enum?: string[];
    enumNames?: string[];
  };
  default?: unknown;
  minimum?: number;
  maximum?: number;
}

export interface ElicitationRequestView {
  id: string;
  sessionId: string;
  message: string;
  mode?: unknown;
  requestedSchema?: {
    properties?: Record<string, ElicitationSchemaProperty>;
    required?: string[];
  };
  url?: string;
}

export interface AcpElicitationCardProps {
  request: ElicitationRequestView;
  onReply: (
    requestId: string,
    action: "accept" | "decline" | "cancel",
    content?: Record<string, unknown>,
  ) => void;
}

/** 在对话流中渲染 Elicitation 表单，不阻塞会话切换。 */
export function AcpElicitationCard({ request, onReply }: AcpElicitationCardProps) {
  const { t } = useI18n();
  const properties = request.requestedSchema?.properties ?? {};
  const required = new Set(request.requestedSchema?.required ?? []);
  const isUrl = Boolean(request.url);
  const [values, setValues] = useState<Record<string, unknown>>(() => {
    const initial: Record<string, unknown> = {};
    for (const [key, property] of Object.entries(properties)) {
      if (property.default !== undefined) initial[key] = property.default;
    }
    return initial;
  });
  const [submitted, setSubmitted] = useState(false);

  const missingRequired = isUrl
    ? false
    : Object.entries(properties).some(
        ([key]) => required.has(key) && isEmptyValue(values[key]),
      ) || [...required].some((key) => !(key in properties) && values[key] === undefined);

  const submit = () => {
    setSubmitted(true);
    if (missingRequired) return;
    const content: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(values)) {
      if (!isEmptyValue(value)) content[key] = value;
    }
    onReply(request.id, "accept", content);
  };

  return (
    <Card className="border-primary/30 bg-card" data-testid="acp-elicitation">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <MessageCircleQuestion className="size-4 text-primary" />
          {t("acp.elicitation.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm whitespace-pre-wrap">{request.message}</p>
        {isUrl ? (
          <a
            href={request.url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-sm text-primary underline underline-offset-4"
          >
            {t("acp.elicitation.openUrl")}
            <ExternalLink className="size-3.5" />
          </a>
        ) : (
          <div className="flex max-h-[45vh] flex-col gap-4 overflow-auto">
            {Object.entries(properties).map(([key, property]) => (
              <ElicitationField
                key={key}
                name={key}
                property={property}
                required={required.has(key)}
                value={values[key]}
                invalid={submitted && required.has(key) && missingRequired}
                onChange={(value) =>
                  setValues((current) => ({ ...current, [key]: value }))
                }
              />
            ))}
          </div>
        )}
      </CardContent>
      <CardFooter className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => onReply(request.id, "cancel")}>
          {t("common.cancel")}
        </Button>
        <Button variant="outline" size="sm" onClick={() => onReply(request.id, "decline")}>
          {t("common.decline")}
        </Button>
        {isUrl ? (
          <Button size="sm" onClick={() => onReply(request.id, "accept")}>
            {t("acp.elicitation.done")}
          </Button>
        ) : (
          <Button size="sm" onClick={submit}>{t("common.submit")}</Button>
        )}
      </CardFooter>
    </Card>
  );
}

function ElicitationField({
  name,
  property,
  required,
  value,
  invalid,
  onChange,
}: {
  name: string;
  property: ElicitationSchemaProperty;
  required: boolean;
  value: unknown;
  invalid?: boolean;
  onChange: (value: unknown) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const label = (property.title || name) + (required ? " *" : "");
  const choices = property.oneOf?.length
    ? property.oneOf.map((item) => ({ value: item.const, label: item.title }))
    : property.enum?.length
      ? property.enum.map((option, index) => ({
          value: option,
          label: property.enumNames?.[index] || option,
        }))
      : [];
  const multiChoices = property.type === "array" ? multiChoicesFor(property) : [];

  if (property.type === "array" && multiChoices.length > 0) {
    const selected = Array.isArray(value) ? value.map((item) => String(item)) : [];
    return (
      <Field aria-labelledby={id + "-label"} className="gap-2">
        <FieldTitle id={id + "-label"}>{label}</FieldTitle>
        {multiChoices.map((choice) => (
          <Checkbox
            key={choice.value}
            isSelected={selected.includes(choice.value)}
            onChange={(checked) => {
              const next = checked
                ? selected.includes(choice.value)
                  ? selected
                  : [...selected, choice.value]
                : selected.filter((item) => item !== choice.value);
              onChange(next);
            }}
          >
            {choice.label}
          </Checkbox>
        ))}
        {property.description ? (
          <p className="text-xs text-muted-foreground">{property.description}</p>
        ) : null}
      </Field>
    );
  }

  if (choices.length > 0) {
    return (
      <Field>
        <FieldLabel id={id + "-label"} htmlFor={id}>
          {label}
        </FieldLabel>
        <Select
          selectedKey={String(value ?? "")}
          onSelectionChange={(key) => onChange(String(key))}
          aria-invalid={invalid}
          aria-label={label}
          placeholder={t("common.choose")}
        >
          <SelectTrigger id={id} aria-labelledby={id + "-label"}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {choices.map((choice) => (
              <SelectItem key={choice.value} id={choice.value}>
                {choice.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {property.description ? (
          <p className="text-xs text-muted-foreground">{property.description}</p>
        ) : null}
      </Field>
    );
  }

  if (property.type === "boolean") {
    return (
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(event) => onChange(event.target.checked)}
        />
        {label}
      </label>
    );
  }

  if (property.type === "number" || property.type === "integer") {
    return (
      <Field>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <Input
          id={id}
          aria-label={label}
          type="number"
          min={property.minimum}
          max={property.maximum}
          aria-invalid={invalid}
          value={value === undefined ? "" : String(value)}
          onChange={(event) =>
            onChange(event.target.value === "" ? "" : Number(event.target.value))
          }
        />
        {property.description ? (
          <p className="text-xs text-muted-foreground">{property.description}</p>
        ) : null}
      </Field>
    );
  }

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        aria-label={label}
        aria-invalid={invalid}
        value={value === undefined ? "" : String(value)}
        onChange={(event) => onChange(event.target.value)}
      />
      {property.description ? (
        <p className="text-xs text-muted-foreground">{property.description}</p>
      ) : null}
    </Field>
  );
}

function isEmptyValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === "" ||
    value === null ||
    (Array.isArray(value) && value.length === 0)
  );
}

function multiChoicesFor(property: ElicitationSchemaProperty) {
  const items = property.items;
  if (!items) return [];
  if (items.anyOf?.length) {
    return items.anyOf.map((item) => ({
      value: item.const,
      label: item.title || item.const,
    }));
  }
  if (items.oneOf?.length) {
    return items.oneOf.map((item) => ({
      value: item.const,
      label: item.title || item.const,
    }));
  }
  if (items.enum?.length) {
    return items.enum.map((option, index) => ({
      value: option,
      label: items.enumNames?.[index] || option,
    }));
  }
  return [];
}
