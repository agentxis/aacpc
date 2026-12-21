import { ExternalLink } from "lucide-react";

import { useI18n } from "@aacpc/components";
import { Badge } from "@aacpc/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@aacpc/components/ui/card";

export function AboutPage() {
  const { t } = useI18n();
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold">{t("about.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("about.description")}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("about.protocolTitle")}</CardTitle>
          <CardDescription>{t("about.protocolDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge>ACP v1</Badge>
          <Badge variant="secondary">stdio JSON-RPC</Badge>
          <Badge variant="secondary">React 19</Badge>
          <Badge variant="secondary">Rush + pnpm</Badge>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("about.links")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <a
            href="https://aacpc.agentxis.com"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-primary underline-offset-4 hover:underline"
          >
            {t("about.website")}
            <ExternalLink className="size-3" />
          </a>
          <a
            href="https://github.com/agentxis/aacpc"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-primary underline-offset-4 hover:underline"
          >
            {t("about.github")}
            <ExternalLink className="size-3" />
          </a>
          <a
            href="https://agentclientprotocol.com/"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-primary underline-offset-4 hover:underline"
          >
            Agent Client Protocol
            <ExternalLink className="size-3" />
          </a>
          <a
            href="https://ui.shadcn.com/"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-primary underline-offset-4 hover:underline"
          >
            shadcn/ui
            <ExternalLink className="size-3" />
          </a>
        </CardContent>
      </Card>
    </div>
  );
}