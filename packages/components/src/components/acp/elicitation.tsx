import { useState } from "react";
import { ExternalLink } from "lucide-react";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Field, FieldLabel } from "../ui/field";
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

export interface AcpElicitationDialogProps {
  request: ElicitationRequestView | null;
  onReply: (
    requestId: string,
    action: "accept" | "decline" | "cancel",
    content?: Record<string, unknown>,
  ) => void;
}

export function AcpElicitationDialog({ request, onReply }: AcpElicitationDialogProps) {
  const [values, setValues] = useState<Record<string, unknown>>({});

  if (!request) return null;

  const properties = request.requestedSchema?.properties ?? {};
  const required = new Set(request.requestedSchema?.required ?? []);
  const isUrl = Boolean(request.url);

  const submit = () => {
    const content: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(values)) {
      if (value !== "" && value !== undefined) content[key] = value;
    }
    onReply(request.id, "accept", content);
  };

  return (
    <Dialog isOpen onOpenChange={(open) => !open && onReply(request.id, "cancel")}>
      <DialogHeader>
        <DialogTitle>Agent 需要补充信息</DialogTitle>
        <DialogDescription className="whitespace-pre-wrap">{request.message}</DialogDescription>
      </DialogHeader>

      {isUrl ? (
        <a
          href={request.url}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1 text-sm text-primary underline underline-offset-4"
        >
          打开授权页面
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
              onChange={(value) =>
                setValues((current) => ({ ...current, [key]: value }))
              }
            />
          ))}
        </div>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={() => onReply(request.id, "cancel")}>
          取消
        </Button>
        <Button variant="outline" onClick={() => onReply(request.id, "decline")}>
          拒绝
        </Button>
        {isUrl ? (
          <Button onClick={() => onReply(request.id, "accept")}>我已完成</Button>
        ) : (
          <Button onClick={submit}>提交</Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}

function ElicitationField({
  name,
  property,
  required,
  value,
  onChange,
}: {
  name: string;
  property: ElicitationSchemaProperty;
  required: boolean;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const label = (property.title || name) + (required ? " *" : "");

  if (property.enum && property.enum.length > 0) {
    return (
      <Field>
        <FieldLabel>{label}</FieldLabel>
        <Select
          selectedKey={String(value ?? "")}
          onSelectionChange={(key) => onChange(String(key))}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {property.enum.map((option, index) => (
              <SelectItem key={option} id={option}>
                {property.enumNames?.[index] || option}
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
        <FieldLabel>{label}</FieldLabel>
        <Input
          type="number"
          min={property.minimum}
          max={property.maximum}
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
      <FieldLabel>{label}</FieldLabel>
      <Input
        value={value === undefined ? "" : String(value)}
        onChange={(event) => onChange(event.target.value)}
      />
      {property.description ? (
        <p className="text-xs text-muted-foreground">{property.description}</p>
      ) : null}
    </Field>
  );
}
