import { randomUUID } from "node:crypto";
import type { ChildProcess } from "node:child_process";

import type {
  CreateTerminalRequest,
  KillTerminalRequest,
  ReleaseTerminalRequest,
  TerminalOutputRequest,
  TerminalOutputResponse,
  WaitForTerminalExitRequest,
  WaitForTerminalExitResponse,
} from "@agentclientprotocol/sdk";

import { killTree, spawnDetached } from "./process.js";

const DEFAULT_LIMIT = 2 * 1024 * 1024;

interface TerminalState {
  id: string;
  sessionId: string;
  child: ChildProcess;
  output: string;
  truncated: boolean;
  limit: number;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  exited: Promise<void>;
}

export class TerminalManager {
  private readonly terminals = new Map<string, TerminalState>();

  create(params: CreateTerminalRequest): { terminalId: string } {
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const variable of params.env ?? []) env[variable.name] = variable.value;
    const limit = params.outputByteLimit ?? DEFAULT_LIMIT;
    const child = spawnDetached(params.command, params.args ?? [], {
      cwd: params.cwd ?? process.cwd(),
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const state: TerminalState = {
      id: randomUUID(),
      sessionId: params.sessionId,
      child,
      output: "",
      truncated: false,
      limit,
      exitCode: null,
      signal: null,
      exited: Promise.resolve(),
    };
    const append = (chunk: Buffer) => {
      state.output += chunk.toString("utf8");
      if (Buffer.byteLength(state.output, "utf8") > state.limit) {
        state.output = Buffer.from(state.output, "utf8").subarray(-state.limit).toString("utf8");
        state.truncated = true;
      }
    };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    state.exited = new Promise((resolve) => {
      child.on("close", (code, signal) => {
        state.exitCode = code;
        state.signal = signal;
        resolve();
      });
    });
    this.terminals.set(state.id, state);
    return { terminalId: state.id };
  }

  output(params: TerminalOutputRequest): TerminalOutputResponse {
    const state = this.require(params.terminalId);
    return {
      output: state.output,
      truncated: state.truncated,
      exitStatus:
        state.exitCode === null && state.signal === null
          ? null
          : { exitCode: state.exitCode, signal: state.signal },
    };
  }

  async waitForExit(params: WaitForTerminalExitRequest): Promise<WaitForTerminalExitResponse> {
    const state = this.require(params.terminalId);
    await state.exited;
    return { exitCode: state.exitCode, signal: state.signal };
  }

  kill(params: KillTerminalRequest): Record<string, never> {
    const state = this.terminals.get(params.terminalId);
    if (state) killTree(state.child);
    return {};
  }

  release(params: ReleaseTerminalRequest): Record<string, never> {
    const state = this.terminals.get(params.terminalId);
    if (state) {
      killTree(state.child);
      this.terminals.delete(params.terminalId);
    }
    return {};
  }

  releaseSession(sessionId: string): void {
    for (const [id, state] of this.terminals) {
      if (state.sessionId === sessionId) {
        killTree(state.child);
        this.terminals.delete(id);
      }
    }
  }

  releaseAll(): void {
    for (const [id, state] of this.terminals) {
      killTree(state.child);
      this.terminals.delete(id);
    }
  }

  private require(terminalId: string): TerminalState {
    const state = this.terminals.get(terminalId);
    if (!state) throw new Error("终端不存在: " + terminalId);
    return state;
  }
}
