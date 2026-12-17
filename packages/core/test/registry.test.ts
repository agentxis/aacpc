import { describe, expect, it } from "vitest";

import { checkAgentAvailable, getAllRegistryAgents, getRegistryAgent, installAgent } from "../src/registry";

describe("agent registry", () => {
  it("provides built-in presets with metadata", () => {
    const all = getAllRegistryAgents();
    expect(all.length).toBeGreaterThanOrEqual(36);
    for (const item of all) {
      expect(item.id).toBeTruthy();
      expect(item.name).toBeTruthy();
      expect(item.command).toBeTruthy();
      expect(item.installHint).toBeTruthy();
    }
    expect(getRegistryAgent("opencode")?.command).toBe("opencode");
    expect(getRegistryAgent("dsh")?.name).toContain("DeepSeek");
    expect(getRegistryAgent("missing")).toBeUndefined();
  });

  it("checks executable availability without a shell", () => {
    expect(checkAgentAvailable(process.execPath)).toBe(true);
    expect(checkAgentAvailable("/definitely/not/a/real/aacpc-binary")).toBe(false);
    expect(checkAgentAvailable("")).toBe(false);
  });

  it("does not auto-install unknown or binary-only agents", () => {
    expect(installAgent("missing")).toBe(false);
    expect(installAgent("opencode")).toBe(false);
  });
});
