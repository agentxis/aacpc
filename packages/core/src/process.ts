import { spawn, type ChildProcess, type SpawnOptions } from "node:child_process";

export function spawnDetached(command: string, args: string[], options: SpawnOptions = {}): ChildProcess {
  return spawn(command, args, { ...options, detached: process.platform !== "win32" });
}

export function killTree(child: ChildProcess, signal: NodeJS.Signals = "SIGTERM"): void {
  if (!child.pid) return;
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    } else {
      process.kill(-child.pid, signal);
    }
  } catch {
    try {
      child.kill(signal);
    } catch {
      // already gone
    }
  }
}

export function killTreeHard(child: ChildProcess): void {
  killTree(child, "SIGTERM");
  setTimeout(() => {
    if (child.exitCode === null && !child.killed) killTree(child, "SIGKILL");
  }, 1500).unref();
}
