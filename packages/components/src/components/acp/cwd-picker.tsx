import { useEffect, useState } from "react";
import { ArrowUp, Folder, HardDrive } from "lucide-react";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { ScrollArea } from "../ui/scroll-area";
import { Spinner } from "../ui/spinner";
import { useI18n } from "../../i18n";

export interface DirEntry {
  name: string;
  path: string;
}

export interface DirListing {
  path: string;
  parent: string;
  entries: DirEntry[];
}

export interface AcpCwdPickerProps {
  open: boolean;
  value: string;
  onOpenChange: (open: boolean) => void;
  onChange: (path: string) => void;
  loadDirs: (path?: string) => Promise<DirListing>;
}

export function AcpCwdPicker({
  open,
  value,
  onOpenChange,
  onChange,
  loadDirs,
}: AcpCwdPickerProps) {
  const { t } = useI18n();
  const [data, setData] = useState<DirListing | null>(null);
  const [path, setPath] = useState(value);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (target?: string) => {
    setLoading(true);
    setError(null);
    try {
      const listing = await loadDirs(target);
      setData(listing);
      setPath(listing.path);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void load(value || undefined);
  }, [open]);

  return (
    <Dialog isOpen={open} onOpenChange={onOpenChange} className="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{t("acp.cwdPicker.title")}</DialogTitle>
        <DialogDescription>{t("acp.cwdPicker.description")}</DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-2">
        <Button
          size="icon"
          variant="outline"
          aria-label={t("acp.cwdPicker.up")}
          onClick={() => data && void load(data.parent)}
        >
          <ArrowUp />
        </Button>
        <Input
          dir="ltr"
          value={path}
          onChange={(event) => setPath(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void load(path);
          }}
          className="font-mono text-xs"
        />
        <Button variant="outline" onClick={() => void load(path)}>
          {t("acp.cwdPicker.go")}
        </Button>
        <Button variant="ghost" onClick={() => void load(undefined)}>
          <HardDrive data-icon="inline-start" />
          {t("acp.cwdPicker.home")}
        </Button>
      </div>

      <ScrollArea className="h-72 rounded-xl border">
        <div className="flex flex-col p-2">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-4 text-sm text-muted-foreground">
              <Spinner /> {t("common.loading")}
            </div>
          ) : error ? (
            <p className="p-4 text-sm text-destructive">{error}</p>
          ) : data?.entries.length ? (
            data.entries.map((entry) => (
              <Button
                key={entry.path}
                variant="ghost"
                className="justify-start gap-2 font-normal"
                onClick={() => void load(entry.path)}
              >
                <Folder data-icon="inline-start" />
                <span className="truncate">{entry.name}</span>
              </Button>
            ))
          ) : (
            <p className="p-4 text-sm text-muted-foreground">{t("acp.cwdPicker.empty")}</p>
          )}
        </div>
      </ScrollArea>

      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("common.cancel")}
        </Button>
        <Button
          onClick={() => {
            if (data) onChange(data.path);
            onOpenChange(false);
          }}
          isDisabled={!data}
        >
          {t("acp.cwdPicker.choose")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}