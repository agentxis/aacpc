import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { AgentConfigStore } from "../src/agents-store";

const dirs: string[] = [];
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "aacpc-agents-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("AgentConfigStore", () => {
  it("saves, describes and persists custom configs atomically", () => {
    const dir = tempDir();
    const store = new AgentConfigStore(dir);
    const saved = store.save("mock", {
      type: "custom",
      command: "node",
      args: ["agent.mjs", ""],
      env: { OK_KEY: "value", "9BAD": "ignored", "A-B": "ignored" },
      defaultModel: " m1 ",
      description: " demo ",
      displayName: "Mock",
    });
    expect(saved.name).toBe("mock");
    expect(saved.config.args).toEqual(["agent.mjs"]);
    expect(saved.config.env).toEqual({ OK_KEY: "value" });
    expect(saved.config.defaultModel).toBe("m1");
    expect(saved.config.displayName).toBe("Mock");

    const file = join(dir, "agents.json");
    expect(JSON.parse(readFileSync(file, "utf8")).mock.defaultModel).toBe("m1");
    expect(statSync(file).mode & 0o777).toBe(0o600);

    const reloaded = new AgentConfigStore(dir);
    const info = reloaded.describe("mock", reloaded.get("mock")!);
    expect(info).toMatchObject({ name: "mock", command: "node", displayName: "Mock" });
    expect(info.args).toEqual(["agent.mjs"]);
    expect(reloaded.list()).toHaveLength(1);
  });

  it("rejects invalid names and missing commands", () => {
    const store = new AgentConfigStore(tempDir());
    expect(() => store.save("", { type: "custom", command: "node" })).toThrow();
    expect(() => store.save("bad name", { type: "custom", command: "node" })).toThrow();
    expect(() => store.save("a".repeat(65), { type: "custom", command: "node" })).toThrow();
    expect(() => store.save("ok", { type: "custom", command: "  " })).toThrow();
  });

  it("normalizes legacy array format and removes agents", () => {
    const dir = tempDir();
    const store = new AgentConfigStore(dir);
    store.save("x", { type: "custom", command: "node" });
    expect(store.remove("x")).toBe(true);
    expect(store.remove("x")).toBe(false);
    expect(store.list()).toEqual([]);
  });
});
