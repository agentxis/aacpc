import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Pause, Pencil, Play, Plus, RotateCw, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@aacpc/components";
import { Badge } from "@aacpc/components/ui/badge";
import { Button } from "@aacpc/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@aacpc/components/ui/card";
import { Checkbox } from "@aacpc/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@aacpc/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@aacpc/components/ui/empty";
import { Field, FieldLabel } from "@aacpc/components/ui/field";
import { Input } from "@aacpc/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@aacpc/components/ui/select";
import { Skeleton } from "@aacpc/components/ui/skeleton";
import { Textarea } from "@aacpc/components/ui/textarea";

import type {
  CreateScheduleRequest,
  SchedulePermission,
  ScheduleTargetInput,
  ScheduleTaskView,
  ScheduleTimingInput,
  UpdateScheduleRequest,
} from "@aacpc/protocol";
import { api } from "@/lib/api";

type TimingKind = ScheduleTimingInput["kind"];
type TargetKind = ScheduleTargetInput["kind"];

interface ScheduleForm {
  id?: string;
  expectedUpdatedAt?: string;
  title: string;
  prompt: string;
  timingKind: TimingKind;
  at: string;
  afterSeconds: string;
  everySeconds: string;
  time: string;
  timeZone: string;
  weekdays: number[];
  expression: string;
  rrule: string;
  targetKind: TargetKind;
  sessionId: string;
  agentId: string;
  cwd: string;
  name: string;
  permission: SchedulePermission;
}

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function localDateTimeValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    date.getFullYear() +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate()) +
    "T" +
    pad(date.getHours()) +
    ":" +
    pad(date.getMinutes())
  );
}

function emptyForm(agentId: string, cwd: string): ScheduleForm {
  return {
    title: "",
    prompt: "",
    timingKind: "daily",
    at: localDateTimeValue(new Date(Date.now() + 60 * 60 * 1000).toISOString()),
    afterSeconds: "300",
    everySeconds: "3600",
    time: "09:00",
    timeZone: browserTimeZone(),
    weekdays: [1, 2, 3, 4, 5],
    expression: "0 9 * * *",
    rrule: "DTSTART;TZID=" + browserTimeZone() + ":20260101T090000\nRRULE:FREQ=DAILY",
    targetKind: "new_once",
    sessionId: "",
    agentId,
    cwd,
    name: "",
    permission: "default",
  };
}

function formFromTask(task: ScheduleTaskView): ScheduleForm {
  const base = emptyForm("", "");
  const timing = task.timing;
  const target = task.target;
  return {
    ...base,
    id: task.id,
    expectedUpdatedAt: task.updatedAt,
    title: task.title,
    prompt: task.prompt,
    timingKind: timing.kind,
    at: localDateTimeValue(task.scheduledAt),
    ...(timing.kind === "after" ? { afterSeconds: String(timing.afterSeconds) } : {}),
    ...(timing.kind === "every" ? { everySeconds: String(timing.everySeconds) } : {}),
    ...(timing.kind === "daily" || timing.kind === "weekly"
      ? { time: timing.time.slice(0, 5), timeZone: timing.timeZone }
      : {}),
    ...(timing.kind === "weekly" ? { weekdays: [...timing.weekdays] } : {}),
    ...(timing.kind === "cron"
      ? { expression: timing.expression, timeZone: timing.timeZone }
      : {}),
    ...(timing.kind === "rrule" ? { rrule: timing.rrule } : {}),
    targetKind: target.kind,
    ...(target.kind === "session"
      ? { sessionId: target.sessionId }
      : { agentId: target.agentId, cwd: target.cwd, name: target.name ?? "" }),
    permission: task.permission,
  };
}

function timingFromForm(form: ScheduleForm): ScheduleTimingInput {
  switch (form.timingKind) {
    case "at": {
      const date = new Date(form.at);
      if (Number.isNaN(date.getTime())) throw new Error("invalid at");
      return { kind: "at", at: date.toISOString() };
    }
    case "after":
      return { kind: "after", afterSeconds: Number(form.afterSeconds) };
    case "every":
      return { kind: "every", everySeconds: Number(form.everySeconds) };
    case "daily":
      return { kind: "daily", time: form.time, timeZone: form.timeZone };
    case "weekly":
      return { kind: "weekly", time: form.time, timeZone: form.timeZone, weekdays: form.weekdays };
    case "cron":
      return { kind: "cron", expression: form.expression, timeZone: form.timeZone };
    case "rrule":
      return { kind: "rrule", rrule: form.rrule };
  }
}

function targetFromForm(form: ScheduleForm): ScheduleTargetInput {
  if (form.targetKind === "session") {
    return { kind: "session", sessionId: form.sessionId };
  }
  return {
    kind: form.targetKind,
    agentId: form.agentId,
    ...(form.cwd.trim() ? { cwd: form.cwd.trim() } : {}),
    ...(form.name.trim() ? { name: form.name.trim() } : {}),
  };
}

export function SchedulesPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const schedules = useQuery({ queryKey: ["schedules"], queryFn: api.schedules });
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: api.sessions });
  const bootstrap = useQuery({ queryKey: ["bootstrap"], queryFn: api.bootstrap });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ScheduleForm | null>(null);

  const weekdayLabels = useMemo(
    () =>
      [1, 2, 3, 4, 5, 6, 7].map((day) =>
        new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(
          new Date(Date.UTC(2024, 0, day)),
        ),
      ),
    [],
  );

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["schedules"] });

  const save = useMutation({
    mutationFn: async (value: ScheduleForm) => {
      const timing = timingFromForm(value);
      const target = targetFromForm(value);
      if (value.id) {
        const patch: UpdateScheduleRequest = {
          title: value.title,
          prompt: value.prompt,
          timing,
          target,
          permission: value.permission,
          expectedUpdatedAt: value.expectedUpdatedAt,
        };
        return api.updateSchedule(value.id, patch);
      }
      const input: CreateScheduleRequest = {
        title: value.title,
        prompt: value.prompt,
        timing,
        target,
        permission: value.permission,
      };
      return api.createSchedule(input);
    },
    onSuccess: () => {
      void refresh();
      setOpen(false);
      setForm(null);
      toast.success(t("schedules.saved"));
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : String(error)),
  });

  const setActive = useMutation({
    mutationFn: (task: ScheduleTaskView) =>
      api.updateSchedule(task.id, {
        active: task.status !== "active",
        expectedUpdatedAt: task.updatedAt,
      }),
    onSuccess: () => void refresh(),
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : String(error)),
  });

  const runNow = useMutation({
    mutationFn: (task: ScheduleTaskView) => api.runSchedule(task.id),
    onSuccess: (result) => {
      void refresh();
      if (result.admitted) toast.success(t("schedules.started"));
      else toast.message(t("schedules.notAdmitted"));
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : String(error)),
  });

  const remove = useMutation({
    mutationFn: (task: ScheduleTaskView) => api.deleteSchedule(task.id),
    onSuccess: () => {
      void refresh();
      toast.success(t("schedules.deleted"));
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : String(error)),
  });

  const defaultAgent = bootstrap.data?.config.defaultAgentId || bootstrap.data?.agents[0]?.id || "";
  const defaultCwd = bootstrap.data?.config.defaultCwd || "";
  const sessionById = new Map((sessions.data ?? []).map((session) => [session.id, session]));

  const update = <K extends keyof ScheduleForm>(key: K, value: ScheduleForm[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  };

  const openCreate = () => {
    setForm(emptyForm(defaultAgent, defaultCwd));
    setOpen(true);
  };

  const openEdit = (task: ScheduleTaskView) => {
    setForm(formFromTask(task));
    setOpen(true);
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-lg font-semibold">{t("schedules.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("schedules.description")}</p>
        </div>
        <Button onClick={openCreate}>
          <Plus data-icon="inline-start" />
          {t("schedules.add")}
        </Button>
      </div>

      {schedules.isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : null}

      {!schedules.isLoading && (schedules.data ?? []).length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("schedules.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("schedules.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}

      <div className="flex flex-col gap-3">
        {(schedules.data ?? []).map((task) => {
          const targetLabel =
            task.target.kind === "session"
              ? sessionById.get(task.target.sessionId)?.title ?? task.target.sessionId
              : task.target.kind === "new_once"
                ? t("schedules.targetNewOnce") + " · " + task.target.agentId
                : t("schedules.targetNew") + " · " + task.target.agentId;
          return (
            <Card key={task.id} size="sm">
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-2">
                      <CalendarClock className="size-4 text-muted-foreground" />
                      <span className="truncate">{task.title}</span>
                      <Badge variant={task.status === "active" ? "default" : "secondary"}>
                        {task.status === "active"
                          ? t("schedules.statusActive")
                          : task.status === "paused"
                            ? t("schedules.statusPaused")
                            : t("schedules.statusEnded")}
                      </Badge>
                    </CardTitle>
                    <CardDescription className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                      <span>{t("schedules.nextRun")}: {new Date(task.scheduledAt).toLocaleString()}</span>
                      <span>{targetLabel}</span>
                      <span>{t("schedules.permissionLabel")}: {task.permission}</span>
                    </CardDescription>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={task.status === "active" ? t("schedules.pause") : t("schedules.resume")}
                      onClick={() => setActive.mutate(task)}
                    >
                      {task.status === "active" ? <Pause /> : <Play />}
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("schedules.run")}
                      onClick={() => runNow.mutate(task)}
                    >
                      <RotateCw />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("schedules.edit")}
                      onClick={() => openEdit(task)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("schedules.delete")}
                      onClick={() => remove.mutate(task)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-1 text-xs text-muted-foreground">
                <div className="line-clamp-2 whitespace-pre-wrap text-foreground/80">
                  {task.prompt}
                </div>
                <div>
                  {task.lastDelivery
                    ? t("schedules.lastDelivery") + ": " + new Date(task.lastDelivery.deliveredAt).toLocaleString()
                    : t("schedules.noDelivery")}
                </div>
                {task.lastError ? (
                  <div className="text-destructive">{t("schedules.error")}: {task.lastError}</div>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog isOpen={open} onOpenChange={setOpen}>
        <DialogHeader>
          <DialogTitle>
            {form?.id ? t("schedules.editTitle") : t("schedules.createTitle")}
          </DialogTitle>
          <DialogDescription>{t("schedules.formDescription")}</DialogDescription>
        </DialogHeader>
        {form ? (
          <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto px-4 py-2">
            <Field>
              <FieldLabel htmlFor="schedule-title">{t("schedules.titleLabel")}</FieldLabel>
              <Input
                id="schedule-title"
                value={form.title}
                onChange={(event) => update("title", event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="schedule-prompt">{t("schedules.promptLabel")}</FieldLabel>
              <Textarea
                id="schedule-prompt"
                value={form.prompt}
                onChange={(event) => update("prompt", event.target.value)}
                rows={4}
              />
            </Field>
            <Field>
              <FieldLabel>{t("schedules.timingLabel")}</FieldLabel>
              <div className="flex flex-wrap gap-2">
                {(["at", "after", "every", "daily", "weekly", "cron", "rrule"] as TimingKind[]).map(
                  (kind) => (
                    <Button
                      key={kind}
                      size="sm"
                      variant={form.timingKind === kind ? "default" : "outline"}
                      onClick={() => update("timingKind", kind)}
                    >
                      {t("schedules.kind" + kind[0]!.toUpperCase() + kind.slice(1))}
                    </Button>
                  ),
                )}
              </div>
            </Field>
            {form.timingKind === "at" ? (
              <Field>
                <FieldLabel htmlFor="schedule-at">{t("schedules.atLabel")}</FieldLabel>
                <Input
                  id="schedule-at"
                  type="datetime-local"
                  value={form.at}
                  onChange={(event) => update("at", event.target.value)}
                />
              </Field>
            ) : null}
            {form.timingKind === "after" ? (
              <Field>
                <FieldLabel htmlFor="schedule-after">{t("schedules.secondsLabel")}</FieldLabel>
                <Input
                  id="schedule-after"
                  type="number"
                  min={1}
                  value={form.afterSeconds}
                  onChange={(event) => update("afterSeconds", event.target.value)}
                />
              </Field>
            ) : null}
            {form.timingKind === "every" ? (
              <Field>
                <FieldLabel htmlFor="schedule-every">{t("schedules.secondsLabel")}</FieldLabel>
                <Input
                  id="schedule-every"
                  type="number"
                  min={60}
                  value={form.everySeconds}
                  onChange={(event) => update("everySeconds", event.target.value)}
                />
              </Field>
            ) : null}
            {form.timingKind === "daily" ||
            form.timingKind === "weekly" ||
            form.timingKind === "cron" ? (
              <Field>
                <FieldLabel htmlFor="schedule-zone">{t("schedules.timeZoneLabel")}</FieldLabel>
                <Input
                  id="schedule-zone"
                  value={form.timeZone}
                  onChange={(event) => update("timeZone", event.target.value)}
                />
              </Field>
            ) : null}
            {form.timingKind === "daily" || form.timingKind === "weekly" ? (
              <Field>
                <FieldLabel htmlFor="schedule-time">{t("schedules.timeLabel")}</FieldLabel>
                <Input
                  id="schedule-time"
                  type="time"
                  value={form.time}
                  onChange={(event) => update("time", event.target.value)}
                />
              </Field>
            ) : null}
            {form.timingKind === "weekly" ? (
              <Field>
                <FieldLabel>{t("schedules.weekdaysLabel")}</FieldLabel>
                <div className="flex flex-wrap gap-3">
                  {weekdayLabels.map((label, index) => {
                    const day = index + 1;
                    return (
                      <Checkbox
                        key={day}
                        isSelected={form.weekdays.includes(day)}
                        onChange={(checked) =>
                          update(
                            "weekdays",
                            checked
                              ? [...new Set([...form.weekdays, day])].sort((a, b) => a - b)
                              : form.weekdays.filter((item) => item !== day),
                          )
                        }
                      >
                        {label}
                      </Checkbox>
                    );
                  })}
                </div>
              </Field>
            ) : null}
            {form.timingKind === "cron" ? (
              <Field>
                <FieldLabel htmlFor="schedule-cron">{t("schedules.cronLabel")}</FieldLabel>
                <Input
                  id="schedule-cron"
                  value={form.expression}
                  placeholder="0 9 * * *"
                  onChange={(event) => update("expression", event.target.value)}
                />
              </Field>
            ) : null}
            {form.timingKind === "rrule" ? (
              <Field>
                <FieldLabel htmlFor="schedule-rrule">{t("schedules.rruleLabel")}</FieldLabel>
                <Textarea
                  id="schedule-rrule"
                  value={form.rrule}
                  rows={3}
                  onChange={(event) => update("rrule", event.target.value)}
                />
              </Field>
            ) : null}
            <Field>
              <FieldLabel>{t("schedules.targetLabel")}</FieldLabel>
              <div className="flex flex-wrap gap-2">
                {(["session", "new_once", "new"] as TargetKind[]).map((kind) => (
                  <Button
                    key={kind}
                    size="sm"
                    variant={form.targetKind === kind ? "default" : "outline"}
                    onClick={() => update("targetKind", kind)}
                  >
                    {kind === "session"
                      ? t("schedules.targetSession")
                      : kind === "new_once"
                        ? t("schedules.targetNewOnce")
                        : t("schedules.targetNew")}
                  </Button>
                ))}
              </div>
            </Field>
            {form.targetKind === "session" ? (
              <Field>
                <FieldLabel>{t("schedules.sessionLabel")}</FieldLabel>
                <Select
                  selectedKey={form.sessionId}
                  onSelectionChange={(key) => update("sessionId", String(key))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(sessions.data ?? [])
                      .filter((session) => !session.archivedAt)
                      .map((session) => (
                        <SelectItem key={session.id} id={session.id}>
                          {session.title}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : (
              <>
                <Field>
                  <FieldLabel>{t("schedules.agentLabel")}</FieldLabel>
                  <Select
                    selectedKey={form.agentId}
                    onSelectionChange={(key) => update("agentId", String(key))}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(bootstrap.data?.agents ?? []).map((agent) => (
                        <SelectItem key={agent.id} id={agent.id}>
                          {agent.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="schedule-cwd">{t("schedules.cwdLabel")}</FieldLabel>
                  <Input
                    id="schedule-cwd"
                    value={form.cwd}
                    onChange={(event) => update("cwd", event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="schedule-name">{t("schedules.nameLabel")}</FieldLabel>
                  <Input
                    id="schedule-name"
                    value={form.name}
                    onChange={(event) => update("name", event.target.value)}
                  />
                </Field>
              </>
            )}
            <Field>
              <FieldLabel>{t("schedules.permissionLabel")}</FieldLabel>
              <Select
                selectedKey={form.permission}
                onSelectionChange={(key) => update("permission", String(key) as SchedulePermission)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["default", "ask", "allow", "deny"] as SchedulePermission[]).map((value) => (
                    <SelectItem key={value} id={value}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t("schedules.cancel")}
          </Button>
          <Button isDisabled={save.isPending} onClick={() => form && save.mutate(form)}>
            {t("schedules.save")}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
