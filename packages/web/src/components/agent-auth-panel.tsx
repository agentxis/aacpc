import { ExternalLink, ShieldCheck } from "lucide-react";

import { useI18n } from "@aacpc/components";
import { Button } from "@aacpc/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@aacpc/components/ui/card";
import { Spinner } from "@aacpc/components/ui/spinner";

import type { AuthMethodView } from "@aacpc/protocol";

export interface AgentAuthPanelProps {
  methods: AuthMethodView[];
  authUrl?: string | null;
  description?: string;
  pending?: boolean;
  onAuthenticate: (methodId: string) => void;
}

export function AgentAuthPanel({
  methods,
  authUrl,
  description,
  pending,
  onAuthenticate,
}: AgentAuthPanelProps) {
  const { t } = useI18n();
  return (
    <Card data-testid="agent-auth-panel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <ShieldCheck data-icon="inline-start" />
          {t("common.authRequired")}
        </CardTitle>
        <CardDescription>{description ?? t("chat.authDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {methods.map((method) => (
            <Button
              key={method.id}
              size="sm"
              onClick={() => onAuthenticate(method.id)}
              isDisabled={pending}
            >
              {method.name}
            </Button>
          ))}
        </div>
        {pending ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner />
            {t("chat.authPending")}
          </p>
        ) : null}
        {authUrl ? (
          <div className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{t("chat.authUrlLabel")}</span>
            <a
              href={authUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 break-all text-primary underline underline-offset-4"
            >
              {t("chat.openAuthUrl")}
              <ExternalLink className="size-3.5 shrink-0" />
            </a>
            <code className="break-all rounded bg-muted px-2 py-1 font-mono text-[11px]">
              {authUrl}
            </code>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
