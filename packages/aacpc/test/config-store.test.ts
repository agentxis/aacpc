import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { AppConfigStore, defaultAppConfig } from "../src/server/config-store";

const dirs: string[] = [];
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "aacpc-config-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("AppConfigStore", () => {
  it("returns defaults with ask permission policy", () => {
    const defaults = defaultAppConfig();
    expect(defaults).toMatchObject({
      version: 1,
      language: "auto",
      theme: "system",
      defaultAgentId: "",
      defaultModel: "",
      defaultPermission: "ask",
      showThoughts: true,
      showToolOutput: true,
    });
    expect(new AppConfigStore(tempDir()).read()).toEqual(defaults);
  });

  it("falls back on corrupt JSON and invalid fields", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "config.json"), "{not json");
    expect(new AppConfigStore(dir).read().defaultPermission).toBe("ask");
    writeFileSync(
      join(dir, "config.json"),
      JSON.stringify({ defaultPermission: "wild", theme: "neon", language: "fr", defaultCwd: "" }),
    );
    const loaded = new AppConfigStore(dir).read();
    expect(loaded.defaultPermission).toBe("ask");
    expect(loaded.theme).toBe("system");
    expect(loaded.language).toBe("auto");
    expect(loaded.defaultCwd).toBe(defaultAppConfig().defaultCwd);
  });

  it("merges partial updates and persists defaults", () => {
    const dir = tempDir();
    const store = new AppConfigStore(dir);
    const saved = store.save({
      ...store.read(),
      theme: "dark",
      language: "en",
      defaultAgentId: "mock",
      defaultModel: "m1",
      defaultPermission: "allow",
    });
    expect(saved.theme).toBe("dark");
    expect(saved.language).toBe("en");
    const reloaded = new AppConfigStore(dir).read();
    expect(reloaded).toMatchObject({
      theme: "dark",
      language: "en",
      defaultAgentId: "mock",
      defaultModel: "m1",
      defaultPermission: "allow",
    });
  });
});
