import { ExternalLink } from "lucide-react";

import { Badge } from "@aacpc/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@aacpc/components/ui/card";

export function AboutPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold">关于 AACPC</h1>
        <p className="text-sm text-muted-foreground">
          AACPC（Alternative Agent Client Protocol Client）是 Agent Client Protocol
          的本地 Web 客户端。浏览器是 UI，Node 进程是 ACP client。
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>协议与运行时</CardTitle>
          <CardDescription>
            AACPC 使用 @agentclientprotocol/sdk 的稳定 ACP v1 入口。
          </CardDescription>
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
          <CardTitle>链接</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <a
            href="https://aacpc.agentxis.com"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-primary underline-offset-4 hover:underline"
          >
            官网 aacpc.agentxis.com
            <ExternalLink className="size-3" />
          </a>
          <a
            href="https://github.com/agentxis/aacpc"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-primary underline-offset-4 hover:underline"
          >
            GitHub 仓库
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
