import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Globe, QrCode, RefreshCw, TriangleAlert } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { copyText, intlLocaleFor, useI18n } from "@aacpc/components";
import { Alert, AlertDescription, AlertTitle } from "@aacpc/components/ui/alert";
import { Badge } from "@aacpc/components/ui/badge";
import { Button } from "@aacpc/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@aacpc/components/ui/card";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@aacpc/components/ui/dialog";
import { Spinner } from "@aacpc/components/ui/spinner";

import type {
  RemoteAccessDeploymentView,
  RemoteAccessInviteView,
  RemoteAccessSessionView,
} from "@aacpc/protocol";
import { api } from "@/lib/api";

type InvitePhase =
  | "idle"
  | "creating"
  | "pending"
  | "cancelling"
  | "used"
  | "expired"
  | "cancelled"
  | "replaced"
  | "error";

type InviteError = "createFailed" | "cancelFailed" | "statusFailed";

export function RemoteAccessPage() {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const statusQuery = useQuery({
    queryKey: ["remote-access"],
    queryFn: api.remoteAccess,
    refetchInterval: 2000,
    retry: false,
  });

  const [copied, setCopied] = useState(false);
  const [invite, setInvite] = useState<RemoteAccessInviteView | null>(null);
  const [phase, setPhase] = useState<InvitePhase>("idle");
  const [inviteError, setInviteError] = useState<InviteError | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [revoking, setRevoking] = useState<RemoteAccessSessionView | null>(null);
  const [logoutPending, setLogoutPending] = useState(false);

  const deployment = statusQuery.data?.deployment;
  const loginUrl = statusQuery.data?.loginUrl;

  useEffect(() => {
    setCopied(false);
  }, [deployment?.url, deployment?.loginUrlAllowed]);

  useEffect(() => {
    if (phase !== "pending" || invite === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [phase, invite]);

  const remainingSeconds =
    phase === "pending" && invite !== null
      ? Math.max(0, Math.ceil((deadline - now) / 1000))
      : 0;

  useEffect(() => {
    if (phase === "pending" && invite !== null && remainingSeconds <= 0) {
      setPhase("expired");
      setInvite(null);
    }
  }, [phase, invite, remainingSeconds]);

  useEffect(() => {
    if (phase !== "pending" || invite === null) return;
    let stopped = false;
    let timer: number | null = null;
    const poll = async () => {
      try {
        const status = await api.remoteInvite(invite.id);
        if (stopped) return;
        if (status.status !== "pending") {
          setInvite(null);
          setPhase(status.status);
          return;
        }
      } catch {
        if (!stopped) {
          setPhase("error");
          setInviteError("statusFailed");
        }
        return;
      }
      if (!stopped) timer = window.setTimeout(() => void poll(), 1000);
    };
    timer = window.setTimeout(() => void poll(), 1000);
    return () => {
      stopped = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [phase, invite]);

  const copyLink = async () => {
    if (!deployment) return;
    const value = deployment.loginUrlAllowed && loginUrl ? loginUrl : deployment.url;
    const ok = await copyText(value);
    if (ok) {
      setCopied(true);
      toast.success(t("remoteAccess.linkCopied"));
    } else {
      toast.error(t("remoteAccess.copyFailed"));
    }
  };

  const createInvite = async () => {
    if (phase === "creating" || phase === "cancelling") return;
    setPhase("creating");
    setInviteError(null);
    setInvite(null);
    try {
      const created = await api.createRemoteInvite();
      const startedAt = Date.now();
      setInvite(created);
      setDeadline(startedAt + created.lifetimeMs);
      setNow(startedAt);
      setPhase("pending");
    } catch {
      setPhase("error");
      setInviteError("createFailed");
    }
  };

  const cancelInvite = async () => {
    if (invite === null || phase === "creating" || phase === "cancelling") return;
    setPhase("cancelling");
    setInviteError(null);
    try {
      const status = await api.cancelRemoteInvite(invite.id);
      setInvite(null);
      setPhase(status.status);
    } catch {
      setPhase("error");
      setInviteError("cancelFailed");
    }
  };

  const retryInvite = () => {
    if (invite !== null) {
      setInviteError(null);
      setPhase("pending");
      setNow(Date.now());
      return;
    }
    void createInvite();
  };

  const confirmLogout = async () => {
    if (revoking === null) return;
    setLogoutPending(true);
    try {
      await api.revokeRemoteSession(revoking.id);
      toast.success(t("remoteAccess.loggedOut"));
      setRevoking(null);
      await queryClient.invalidateQueries({ queryKey: ["remote-access"] });
    } catch {
      toast.error(t("remoteAccess.logoutFailed"));
    } finally {
      setLogoutPending(false);
    }
  };

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(intlLocaleFor(locale), {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }),
    [locale],
  );

  if (statusQuery.isLoading) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
        <PageHeader />
        <Card>
          <CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Spinner className="size-4" />
            {t("remoteAccess.loading")}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (statusQuery.isError || !deployment) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
        <PageHeader />
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>{t("remoteAccess.loadFailed")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>
              {statusQuery.error instanceof Error
                ? statusQuery.error.message
                : t("remoteAccess.loadFailed")}
            </span>
            <Button variant="outline" size="sm" onClick={() => void statusQuery.refetch()}>
              {t("remoteAccess.retry")}
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const sessions = statusQuery.data?.sessions ?? [];
  const confirmedLink = deployment.loginUrlAllowed && loginUrl ? loginUrl : deployment.url;
  const busy = phase === "creating" || phase === "cancelling";
  const visibleInvite = phase === "pending" ? invite : null;
  const regenerate =
    invite !== null || phase === "used" || phase === "expired" || phase === "replaced";
  const showQrErrors = inviteError === "createFailed" || inviteError === "cancelFailed";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
      <PageHeader />

      {deployment.availability !== "available" ? (
        <Alert>
          <TriangleAlert />
          <AlertTitle>{t("remoteAccess.noticeTitle")}</AlertTitle>
          <AlertDescription>
            {deployment.availability === "unreachable-host"
              ? t("remoteAccess.unreachableHost")
              : t("remoteAccess.untrustedHost")}
          </AlertDescription>
        </Alert>
      ) : (
        <p className="text-sm text-muted-foreground">{t("remoteAccess.addressDescription")}</p>
      )}

      <AccessAddressCard
        deployment={deployment}
        link={confirmedLink}
        copied={copied}
        onCopy={() => void copyLink()}
      />

      {deployment.availability === "available" ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2">
                <QrCode className="size-4" />
                {t("remoteAccess.qrTitle")}
              </CardTitle>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={regenerate ? "outline" : "default"}
                  isDisabled={busy}
                  onClick={() => void createInvite()}
                >
                  {regenerate ? t("remoteAccess.regenerate") : t("remoteAccess.generate")}
                </Button>
                {invite !== null ? (
                  <Button
                    size="sm"
                    variant="outline"
                    isDisabled={busy}
                    onClick={() => void cancelInvite()}
                  >
                    {t("remoteAccess.cancel")}
                  </Button>
                ) : null}
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {phase !== "idle" && phase !== "cancelled" ? (
              <div className="flex flex-col gap-3">
                {visibleInvite !== null ? (
                  <div className="flex flex-col items-start gap-3">
                    <div className="w-fit rounded-xl bg-white p-3 shadow-xs">
                      <QRCodeSVG
                        value={visibleInvite.url}
                        size={220}
                        level="M"
                        marginSize={4}
                        bgColor="#ffffff"
                        fgColor="#000000"
                        role="img"
                        aria-label={t("remoteAccess.qrLabel")}
                      />
                    </div>
                    <p className="text-sm text-muted-foreground" role="timer" aria-live="off">
                      {t("remoteAccess.expires", { seconds: String(remainingSeconds) })}
                    </p>
                    <CredentialWarning http={deployment.http} method="qr" />
                  </div>
                ) : null}
                {phase === "creating" ? (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                    <Spinner className="size-4" />
                    {t("remoteAccess.creating")}
                  </p>
                ) : null}
                {phase === "cancelling" ? (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                    <Spinner className="size-4" />
                    {t("remoteAccess.cancelling")}
                  </p>
                ) : null}
                {phase === "expired" ? (
                  <Alert>
                    <TriangleAlert />
                    <AlertDescription>{t("remoteAccess.expired")}</AlertDescription>
                  </Alert>
                ) : null}
                {phase === "used" || phase === "replaced" ? (
                  <p className="text-sm text-muted-foreground" role="status">
                    {phase === "used" ? t("remoteAccess.used") : t("remoteAccess.replaced")}
                  </p>
                ) : null}
                {showQrErrors && inviteError !== null ? (
                  <Alert variant="destructive">
                    <TriangleAlert />
                    <AlertDescription className="flex flex-col items-start gap-3">
                      <span>{t(`remoteAccess.${inviteError}`)}</span>
                      <Button variant="outline" size="sm" onClick={retryInvite}>
                        {t("remoteAccess.retry")}
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : null}
                {inviteError === "statusFailed" ? (
                  <Alert variant="destructive">
                    <TriangleAlert />
                    <AlertDescription className="flex flex-col items-start gap-3">
                      <span>{t("remoteAccess.statusFailed")}</span>
                      <Button variant="outline" size="sm" onClick={retryInvite}>
                        {t("remoteAccess.retry")}
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {sessions.length > 0 ? (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>{t("remoteAccess.devicesTitle")}</CardTitle>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void statusQuery.refetch()}
                isDisabled={statusQuery.isFetching}
              >
                <RefreshCw
                  data-icon="inline-start"
                  className={statusQuery.isFetching ? "animate-spin" : undefined}
                />
                {t("remoteAccess.reload")}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col divide-y">
            {sessions.map((session) => (
              <DeviceRow
                key={session.id}
                session={session}
                dateFormatter={dateFormatter}
                onLogout={() => setRevoking(session)}
              />
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Dialog
        isOpen={revoking !== null}
        onOpenChange={(open) => {
          if (!open && !logoutPending) setRevoking(null);
        }}
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>
            {t("remoteAccess.confirmLogout", {
              name: revoking ? deviceName(revoking, t("remoteAccess.unknownDevice")) : "",
            })}
          </DialogTitle>
          <DialogDescription>{t("remoteAccess.logoutImpact")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            isDisabled={logoutPending}
            onClick={() => setRevoking(null)}
          >
            {t("common.cancel")}
          </Button>
          <Button
            variant="destructive"
            isDisabled={logoutPending}
            onClick={() => void confirmLogout()}
          >
            {t("remoteAccess.logout")}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

function PageHeader() {
  const { t } = useI18n();
  return (
    <div>
      <h1 className="font-heading text-lg font-semibold">{t("remoteAccess.title")}</h1>
      <p className="text-sm text-muted-foreground">{t("remoteAccess.description")}</p>
    </div>
  );
}

function AccessAddressCard({
  deployment,
  link,
  copied,
  onCopy,
}: {
  deployment: RemoteAccessDeploymentView;
  link: string;
  copied: boolean;
  onCopy: () => void;
}) {
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Globe className="size-4" />
          {t("remoteAccess.addressTitle")}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 rounded-lg border bg-muted/40 px-3 py-2">
            <code
              dir="ltr"
              title={link}
              className="block truncate font-mono text-xs text-muted-foreground"
            >
              {link}
            </code>
          </div>
          <Button variant="outline" size="sm" onClick={onCopy}>
            <Copy data-icon="inline-start" />
            {t("remoteAccess.copyLink")}
          </Button>
        </div>
        {copied && deployment.loginUrlAllowed ? (
          <CredentialWarning http={deployment.http} method="link" />
        ) : null}
      </CardContent>
    </Card>
  );
}

function DeviceRow({
  session,
  dateFormatter,
  onLogout,
}: {
  session: RemoteAccessSessionView;
  dateFormatter: Intl.DateTimeFormat;
  onLogout: () => void;
}) {
  const { t } = useI18n();
  const name = deviceName(session, t("remoteAccess.unknownDevice"));
  const login = new Date(session.createdAt);
  const loginText = Number.isFinite(login.getTime()) ? dateFormatter.format(login) : "-";
  return (
    <div
      data-testid={session.current ? "current-remote-device" : "remote-device"}
      className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Globe className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium">{name}</span>
            <Badge variant={session.online ? "secondary" : "outline"} className="gap-1">
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${session.online ? "bg-emerald-500" : "bg-muted-foreground/50"}`}
              />
              {session.online ? t("remoteAccess.online") : t("remoteAccess.offline")}
            </Badge>
            {session.current ? (
              <Badge variant="outline">{t("remoteAccess.currentDevice")}</Badge>
            ) : null}
          </div>
          <span className="text-xs text-muted-foreground">
            {t("remoteAccess.lastLogin")}：<time dateTime={session.createdAt}>{loginText}</time>
          </span>
        </div>
      </div>
      {!session.current ? (
        <Button size="sm" variant="outline" onClick={onLogout}>
          {t("remoteAccess.logout")}
        </Button>
      ) : null}
    </div>
  );
}

function CredentialWarning({
  http,
  method,
}: {
  http: boolean;
  method: "link" | "qr";
}) {
  const { t } = useI18n();
  return (
    <Alert>
      <TriangleAlert />
      <AlertDescription className="flex flex-col gap-1">
        <span className="font-medium">
          {method === "link"
            ? t("remoteAccess.linkWarningTitle")
            : t("remoteAccess.warningTitle")}
        </span>
        <span>{method === "link" ? t("remoteAccess.linkWarning") : t("remoteAccess.warning")}</span>
        {http ? <span>{t("remoteAccess.httpWarning")}</span> : null}
      </AlertDescription>
    </Alert>
  );
}

function deviceName(session: RemoteAccessSessionView, fallback: string): string {
  return session.name.trim() || fallback;
}
