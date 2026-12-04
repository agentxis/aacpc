import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { FolderOpen, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AcpCwdPicker } from "@aacpc/components";
import { Button } from "@aacpc/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@aacpc/components/ui/card";
import { Field, FieldLabel } from "@aacpc/components/ui/field";
import { Input } from "@aacpc/components/ui/input";
import { Switch } from "@aacpc/components/ui/switch";
import { Badge } from "@aacpc/components/ui/badge";

import { api } from "@/lib/api";

export function SettingsPage() {
  const queryClient = useQueryClient();
  const bootstrap = useQuery({ queryKey: ["bootstrap"], queryFn: api.bootstrap });
  const { theme, setTheme } = useTheme();
  const [defaultCwd, setDefaultCwd] = useState("");
  const [showThoughts, setShowThoughts] = useState(true);
  const [showToolOutput, setShowToolOutput] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!bootstrap.data) return;
    setDefaultCwd(bootstrap.data.config.defaultCwd);
    setShowThoughts(bootstrap.data.config.showThoughts);
    setShowToolOutput(bootstrap.data.config.showToolOutput);
  }, [bootstrap.data]);

  const save = useMutation({
    mutationFn: () =>
      api.updateConfig({
        defaultCwd,
        showThoughts,
        showToolOutput,
        theme: (theme as "system" | "light" | "dark") ?? "system",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      toast.success("设置已保存");
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold">设置</h1>
        <p className="text-sm text-muted-foreground">偏好保存在本机 ~/.aacpc/config.json。</p>
      </div>

      <Card className="shrink-0">
        <CardHeader>
          <CardTitle>外观</CardTitle>
          <CardDescription>主题与聊天展示偏好。</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-wrap gap-2">
            {(["system", "light", "dark"] as const).map((item) => (
              <Button
                key={item}
                size="sm"
                variant={theme === item ? "default" : "outline"}
                onClick={() => setTheme(item)}
              >
                {item === "system" ? "跟随系统" : item === "light" ? "浅色" : "深色"}
              </Button>
            ))}
          </div>

          <Field orientation="horizontal">
            <FieldLabel htmlFor="show-thoughts">显示思考过程</FieldLabel>
            <Switch
              id="show-thoughts"
              isSelected={showThoughts}
              onChange={setShowThoughts}
            />
          </Field>
          <Field orientation="horizontal">
            <FieldLabel htmlFor="show-tool-output">默认展开工具输出</FieldLabel>
            <Switch
              id="show-tool-output"
              isSelected={showToolOutput}
              onChange={setShowToolOutput}
            />
          </Field>
        </CardContent>
      </Card>

      <Card className="shrink-0">
        <CardHeader>
          <CardTitle>工作目录</CardTitle>
          <CardDescription>新建会话时默认使用该目录。</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Input
            value={defaultCwd}
            onChange={(event) => setDefaultCwd(event.target.value)}
            className="font-mono text-xs"
          />
          <Button variant="outline" onClick={() => setPickerOpen(true)}>
            <FolderOpen data-icon="inline-start" />
            浏览
          </Button>
        </CardContent>
      </Card>

      <Card className="shrink-0">
        <CardHeader>
          <CardTitle>数据与安全</CardTitle>
          <CardDescription>
            服务默认只监听 127.0.0.1；所有 API / WebSocket 都需要启动令牌。
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">数据目录</span>
            <code className="truncate rounded bg-muted px-2 py-1 font-mono text-xs">
              {bootstrap.data?.dataDir ?? "-"}
            </code>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">版本</span>
            <Badge variant="secondary">{bootstrap.data?.version ?? "-"}</Badge>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={() => save.mutate()} isDisabled={save.isPending}>
          <Save data-icon="inline-start" />
          保存设置
        </Button>
      </div>

      <AcpCwdPicker
        open={pickerOpen}
        value={defaultCwd}
        onOpenChange={setPickerOpen}
        onChange={setDefaultCwd}
        loadDirs={api.dirs}
      />
    </div>
  );
}