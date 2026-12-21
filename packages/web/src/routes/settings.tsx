import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { FolderOpen, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AcpCwdPicker,
  LOCALE_META,
  SUPPORTED_LOCALES,
  useI18n,
} from "@aacpc/components";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@aacpc/components/ui/select";

import type { AppLanguage } from "@aacpc/protocol";

import { api } from "@/lib/api";

export function SettingsPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const bootstrap = useQuery({ queryKey: ["bootstrap"], queryFn: api.bootstrap });
  const { theme, setTheme } = useTheme();
  const [defaultCwd, setDefaultCwd] = useState("");
  const [showThoughts, setShowThoughts] = useState(true);
  const [showToolOutput, setShowToolOutput] = useState(true);
  const [defaultAgentId, setDefaultAgentId] = useState("");
  const [defaultModel, setDefaultModel] = useState("");
  const [defaultPermission, setDefaultPermission] = useState<"ask" | "allow" | "deny">("ask");
  const [language, setLanguage] = useState<AppLanguage>("auto");
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!bootstrap.data) return;
    setDefaultCwd(bootstrap.data.config.defaultCwd);
    setShowThoughts(bootstrap.data.config.showThoughts);
    setShowToolOutput(bootstrap.data.config.showToolOutput);
    setDefaultAgentId(bootstrap.data.config.defaultAgentId ?? "");
    setDefaultModel(bootstrap.data.config.defaultModel ?? "");
    setDefaultPermission(bootstrap.data.config.defaultPermission ?? "ask");
    setLanguage(bootstrap.data.config.language ?? "auto");
  }, [bootstrap.data]);

  const save = useMutation({
    mutationFn: () =>
      api.updateConfig({
        defaultCwd,
        defaultAgentId,
        defaultModel,
        defaultPermission,
        showThoughts,
        showToolOutput,
        language,
        theme: (theme as "system" | "light" | "dark") ?? "system",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      toast.success(t("settings.saved"));
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : String(error)),
  });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold">{t("settings.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("settings.subtitle")}</p>
      </div>

      <Card className="shrink-0">
        <CardHeader>
          <CardTitle>{t("settings.appearanceTitle")}</CardTitle>
          <CardDescription>{t("settings.appearanceDescription")}</CardDescription>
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
                {item === "system"
                  ? t("settings.themeSystem")
                  : item === "light"
                    ? t("settings.themeLight")
                    : t("settings.themeDark")}
              </Button>
            ))}
          </div>

          <Field>
            <FieldLabel htmlFor="language">{t("settings.language")}</FieldLabel>
            <Select
              selectedKey={language}
              aria-label={t("settings.language")}
              onSelectionChange={(key) => setLanguage(String(key) as AppLanguage)}
            >
              <SelectTrigger id="language" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem id="auto">{t("settings.languageAuto")}</SelectItem>
                {SUPPORTED_LOCALES.map((code) => (
                  <SelectItem key={code} id={code}>
                    {LOCALE_META[code].nativeName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field orientation="horizontal">
            <FieldLabel htmlFor="show-thoughts">{t("settings.showThoughts")}</FieldLabel>
            <Switch
              id="show-thoughts"
              isSelected={showThoughts}
              onChange={setShowThoughts}
            />
          </Field>
          <Field orientation="horizontal">
            <FieldLabel htmlFor="show-tool-output">{t("settings.showToolOutput")}</FieldLabel>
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
          <CardTitle>{t("settings.defaultsTitle")}</CardTitle>
          <CardDescription>{t("settings.defaultsDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <Field>
            <FieldLabel htmlFor="default-agent">{t("settings.defaultAgent")}</FieldLabel>
            <Select
              selectedKey={defaultAgentId || "__auto__"}
              onSelectionChange={(key) => {
                const value = String(key);
                setDefaultAgentId(value === "__auto__" ? "" : value);
              }}
            >
              <SelectTrigger id="default-agent">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem id="__auto__">{t("settings.defaultAgentAuto")}</SelectItem>
                {(bootstrap.data?.agents ?? []).map((agent) => (
                  <SelectItem key={agent.id} id={agent.id}>
                    {agent.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="default-model">{t("settings.defaultModel")}</FieldLabel>
            <Input
              id="default-model"
              value={defaultModel}
              onChange={(event) => setDefaultModel(event.target.value)}
              placeholder={t("settings.defaultModelPlaceholder")}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="default-permission">{t("settings.defaultPermission")}</FieldLabel>
            <Select
              selectedKey={defaultPermission}
              onSelectionChange={(key) =>
                setDefaultPermission(String(key) as "ask" | "allow" | "deny")
              }
            >
              <SelectTrigger id="default-permission">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem id="ask">{t("settings.permissionAsk")}</SelectItem>
                <SelectItem id="allow">{t("settings.permissionAllow")}</SelectItem>
                <SelectItem id="deny">{t("settings.permissionDeny")}</SelectItem>
              </SelectContent>
            </Select>
            {defaultPermission === "allow" ? (
              <p className="text-xs text-destructive">{t("settings.permissionAllowWarning")}</p>
            ) : null}
          </Field>
        </CardContent>
      </Card>

      <Card className="shrink-0">
        <CardHeader>
          <CardTitle>{t("settings.workingDirTitle")}</CardTitle>
          <CardDescription>{t("settings.workingDirDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Input
            dir="ltr"
            value={defaultCwd}
            onChange={(event) => setDefaultCwd(event.target.value)}
            className="font-mono text-xs"
          />
          <Button variant="outline" onClick={() => setPickerOpen(true)}>
            <FolderOpen data-icon="inline-start" />
            {t("common.browse")}
          </Button>
        </CardContent>
      </Card>

      <Card className="shrink-0">
        <CardHeader>
          <CardTitle>{t("settings.dataSecurityTitle")}</CardTitle>
          <CardDescription>{t("settings.dataSecurityDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">{t("settings.dataDir")}</span>
            <code
              dir="ltr"
              className="truncate rounded bg-muted px-2 py-1 font-mono text-xs"
            >
              {bootstrap.data?.dataDir ?? "-"}
            </code>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">{t("settings.version")}</span>
            <Badge variant="secondary">{bootstrap.data?.version ?? "-"}</Badge>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={() => save.mutate()} isDisabled={save.isPending}>
          <Save data-icon="inline-start" />
          {t("settings.save")}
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