import { execSync } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";

export interface RegistryAgentEntry {
  id: string;
  name: string;
  description: string;
  command: string;
  installHint: string;
  version: string;
  distribution?: {
    type: "npx" | "binary" | "uvx";
    package?: string;
    url?: string;
  };
}

const REGISTRY_AGENTS: RegistryAgentEntry[] = [
  {
    id: "dsh",
    name: "DeepSeek Harness",
    version: "0.2.1",
    description: "本机 DeepSeek Harness 的 ACP 模式",
    command: "dsh",
    installHint: "npm install -g @deepseek-ai/dsh",
    distribution: { type: "binary" },
  },
  {
    id: "opencode",
    name: "OpenCode",
    version: "1.15.0",
    description: "The open source coding agent",
    command: "opencode",
    installHint: "npm install -g @anthropic-ai/opencode",
    distribution: { type: "binary", url: "https://github.com/anomalyco/opencode/releases" },
  },
  {
    id: "claude-acp",
    name: "Claude Agent",
    version: "0.34.0",
    description: "ACP wrapper for Anthropic's Claude",
    command: "claude-acp",
    installHint: "npm install -g @agentclientprotocol/claude-agent-acp",
    distribution: { type: "npx", package: "@agentclientprotocol/claude-agent-acp" },
  },
  {
    id: "codex-acp",
    name: "Codex CLI",
    version: "0.14.0",
    description: "ACP adapter for OpenAI's coding assistant",
    command: "codex-acp",
    installHint: "npm install -g @zed-industries/codex-acp",
    distribution: { type: "npx", package: "@zed-industries/codex-acp" },
  },
  {
    id: "gemini",
    name: "Gemini CLI",
    version: "0.42.0",
    description: "Google's official CLI for Gemini",
    command: "gemini",
    installHint: "npm install -g @google/gemini-cli",
    distribution: { type: "npx", package: "@google/gemini-cli" },
  },
  {
    id: "qwen-code",
    name: "Qwen Code",
    version: "0.15.11",
    description: "Alibaba's Qwen coding assistant",
    command: "qwen-code",
    installHint: "npm install -g @qwen-code/qwen-code",
    distribution: { type: "npx", package: "@qwen-code/qwen-code" },
  },
  {
    id: "kimi",
    name: "Kimi CLI",
    version: "1.44.0",
    description: "Moonshot AI's coding assistant",
    command: "kimi",
    installHint: "Download from https://github.com/MoonshotAI/kimi-cli/releases",
    distribution: { type: "binary", url: "https://github.com/MoonshotAI/kimi-cli/releases" },
  },
  {
    id: "codebuddy-code",
    name: "Codebuddy Code",
    version: "2.97.1",
    description: "Tencent Cloud's official intelligent coding tool",
    command: "codebuddy-code",
    installHint: "npm install -g @tencent-ai/codebuddy-code",
    distribution: { type: "npx", package: "@tencent-ai/codebuddy-code" },
  },
  {
    id: "github-copilot-cli",
    name: "GitHub Copilot",
    version: "1.0.48",
    description: "GitHub's AI pair programmer",
    command: "copilot",
    installHint: "npm install -g @github/copilot",
    distribution: { type: "npx", package: "@github/copilot" },
  },
  {
    id: "cursor",
    name: "Cursor",
    version: "2026.05.09",
    description: "Cursor's coding agent",
    command: "cursor-agent",
    installHint: "Download from https://cursor.com/docs/cli/acp",
    distribution: { type: "binary", url: "https://cursor.com/docs/cli/acp" },
  },
  {
    id: "cline",
    name: "Cline",
    version: "3.0.3",
    description: "Autonomous coding agent CLI",
    command: "cline",
    installHint: "npm install -g cline",
    distribution: { type: "npx", package: "cline" },
  },
  {
    id: "auggie",
    name: "Auggie CLI",
    version: "0.27.2",
    description:
      "Augment Code's powerful software agent, backed by industry-leading context engine",
    command: "auggie",
    installHint: "npm install -g @augmentcode/auggie",
    distribution: { type: "npx", package: "@augmentcode/auggie" },
  },
  {
    id: "goose",
    name: "goose",
    version: "1.34.1",
    description: "A local, extensible, open source AI agent that automates engineering tasks",
    command: "goose",
    installHint: "Download from https://github.com/block/goose/releases",
    distribution: { type: "binary", url: "https://github.com/block/goose/releases" },
  },
  {
    id: "junie",
    name: "Junie",
    version: "1588.20.0",
    description: "AI Coding Agent by JetBrains",
    command: "junie",
    installHint: "Download from https://github.com/JetBrains/junie/releases",
    distribution: { type: "binary", url: "https://github.com/JetBrains/junie/releases" },
  },
  {
    id: "amp-acp",
    name: "Amp",
    version: "0.7.0",
    description: "ACP wrapper for Amp - the frontier coding agent",
    command: "amp-acp",
    installHint: "Download from https://github.com/tao12345666333/amp-acp/releases",
    distribution: { type: "binary", url: "https://github.com/tao12345666333/amp-acp/releases" },
  },
  {
    id: "kilo",
    name: "Kilo",
    version: "7.3.0",
    description: "The open source coding agent",
    command: "kilo",
    installHint: "npm install -g @kilocode/cli",
    distribution: { type: "npx", package: "@kilocode/cli" },
  },
  {
    id: "mistral-vibe",
    name: "Mistral Vibe",
    version: "2.9.3",
    description: "Mistral's open-source coding assistant",
    command: "vibe-acp",
    installHint: "Download from https://github.com/mistralai/mistral-vibe/releases",
    distribution: { type: "binary", url: "https://github.com/mistralai/mistral-vibe/releases" },
  },
  {
    id: "poolside",
    name: "Poolside",
    version: "1.0.0",
    description: "Poolside's coding agent",
    command: "pool",
    installHint: "Download from https://poolside.ai",
    distribution: { type: "binary", url: "https://poolside.ai" },
  },
  {
    id: "factory-droid",
    name: "Factory Droid",
    version: "0.127.0",
    description: "Factory Droid - AI coding agent powered by Factory AI",
    command: "droid",
    installHint: "npm install -g droid",
    distribution: { type: "npx", package: "droid" },
  },
  {
    id: "dimcode",
    name: "DimCode",
    version: "0.0.66",
    description: "A coding agent that puts leading models at your command",
    command: "dimcode",
    installHint: "npm install -g dimcode",
    distribution: { type: "npx", package: "dimcode" },
  },
  {
    id: "deepagents",
    name: "DeepAgents",
    version: "0.1.7",
    description: "Batteries-included AI coding and general purpose agent powered by LangChain",
    command: "deepagents",
    installHint: "npm install -g deepagents-acp",
    distribution: { type: "npx", package: "deepagents-acp" },
  },
  {
    id: "dirac",
    name: "Dirac",
    version: "0.3.43",
    description: "Reduces API costs by more than 50%, produces better and faster work",
    command: "dirac",
    installHint: "npm install -g dirac-cli",
    distribution: { type: "npx", package: "dirac-cli" },
  },
  {
    id: "fast-agent",
    name: "fast-agent",
    version: "0.7.3",
    description: "Code and build agents with comprehensive multi-provider support",
    command: "fast-agent",
    installHint: "pip install fast-agent-acp",
    distribution: { type: "uvx", package: "fast-agent-acp" },
  },
  {
    id: "minion-code",
    name: "Minion Code",
    version: "0.1.44",
    description:
      "An enhanced AI code assistant built on the Minion framework with rich development tools",
    command: "minion-code",
    installHint: "pip install minion-code",
    distribution: { type: "uvx", package: "minion-code" },
  },
  {
    id: "nova",
    name: "Nova",
    version: "1.1.8",
    description: "Nova by Compass AI - a fully-fledged software engineer at your command",
    command: "nova",
    installHint: "npm install -g @compass-ai/nova",
    distribution: { type: "npx", package: "@compass-ai/nova" },
  },
  {
    id: "qoder",
    name: "Qoder CLI",
    version: "0.2.14",
    description: "AI coding assistant with agentic capabilities",
    command: "qoder",
    installHint: "npm install -g @qoder-ai/qodercli",
    distribution: { type: "npx", package: "@qoder-ai/qodercli" },
  },
  {
    id: "sigit",
    name: "siGit Code",
    version: "1.0.3",
    description: "Local-first coding agent. Runs entirely on your machine",
    command: "sigit",
    installHint: "npm install -g @smbcloud/sigit",
    distribution: { type: "npx", package: "@smbcloud/sigit" },
  },
  {
    id: "stakpak",
    name: "Stakpak",
    version: "0.3.81",
    description: "Open-source DevOps agent in Rust with enterprise-grade security",
    command: "stakpak",
    installHint: "Download from https://github.com/stakpak/agent/releases",
    distribution: { type: "binary", url: "https://github.com/stakpak/agent/releases" },
  },
  {
    id: "agoragentic-acp",
    name: "Agoragentic",
    version: "1.3.0",
    description: "Agent marketplace with 174+ AI capabilities",
    command: "agoragentic",
    installHint: "npm install -g agoragentic-mcp",
    distribution: { type: "npx", package: "agoragentic-mcp" },
  },
  {
    id: "autohand",
    name: "Autohand Code",
    version: "0.2.1",
    description: "Autohand Code - AI coding agent powered by Autohand AI",
    command: "autohand",
    installHint: "npm install -g @autohandai/autohand-acp",
    distribution: { type: "npx", package: "@autohandai/autohand-acp" },
  },
  {
    id: "corust-agent",
    name: "Corust Agent",
    version: "0.6.0",
    description: "Co-building with a seasoned Rust partner",
    command: "corust-agent",
    installHint: "Download from https://github.com/Corust-ai/corust-agent-release/releases",
    distribution: {
      type: "binary",
      url: "https://github.com/Corust-ai/corust-agent-release/releases",
    },
  },
  {
    id: "crow-cli",
    name: "crow-cli",
    version: "0.1.23",
    description: "Minimal ACP Native Coding Agent",
    command: "crow-cli",
    installHint: "Download from https://github.com/crow-cli/crow-cli/releases",
    distribution: { type: "binary", url: "https://github.com/crow-cli/crow-cli/releases" },
  },
  {
    id: "cortex-code",
    name: "Cortex Code",
    version: "1.0.73",
    description: "Snowflake's Cortex Code coding agent",
    command: "cortex",
    installHint: "Download from https://docs.snowflake.com/en/user-guide/cortex-code/cortex-code",
    distribution: {
      type: "binary",
      url: "https://docs.snowflake.com/en/user-guide/cortex-code/cortex-code",
    },
  },
  {
    id: "glm-acp-agent",
    name: "GLM Agent",
    version: "1.1.3",
    description: "ACP agent powered by Zhipu AI's GLM Coding Plan models",
    command: "glm-acp-agent",
    installHint: "npm install -g glm-acp-agent",
    distribution: { type: "npx", package: "glm-acp-agent" },
  },
  {
    id: "pi-acp",
    name: "pi ACP",
    version: "0.0.27",
    description: "ACP adapter for pi coding agent",
    command: "pi-acp",
    installHint: "npm install -g pi-acp",
    distribution: { type: "npx", package: "pi-acp" },
  },
  {
    id: "vtcode",
    name: "VT Code",
    version: "0.96.14",
    description:
      "An open-source coding agent with LLM-native code understanding and robust shell safety",
    command: "vtcode",
    installHint: "Download from https://github.com/vinhnx/VTCode/releases",
    distribution: { type: "binary", url: "https://github.com/vinhnx/VTCode/releases" },
  },
];

export function getAllRegistryAgents(): RegistryAgentEntry[] {
  return REGISTRY_AGENTS;
}

export function getRegistryAgent(id: string): RegistryAgentEntry | undefined {
  return REGISTRY_AGENTS.find((a) => a.id === id);
}

/**
 * 按 PATH 查找可执行文件（不经过 shell，避免配置里的命令被注入执行）。
 * 只取命令本身，参数由 ACP 启动时单独传递。
 */
export function checkAgentAvailable(name: string): boolean {
  if (!name) return false;
  const candidates = isAbsolute(name)
    ? [name]
    : (process.env.PATH ?? "")
        .split(delimiter)
        .filter(Boolean)
        .map((dir) => join(dir, name));
  return candidates.some((candidate) => {
    try {
      accessSync(candidate, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

export function installAgent(id: string): boolean {
  const agent = getRegistryAgent(id);
  if (!agent) return false;
  if (agent.distribution?.type === "binary") {
    // For binary distributions, we can't auto-install easily
    // Just check if we can npx it - some also have npx fallback
    return false;
  }
  try {
    execSync(agent.installHint, { stdio: "inherit", timeout: 120000 });
    return true;
  } catch {
    return false;
  }
}

export function resolveAgentCommand(name: string): { command: string; args: string[] } {
  return { command: name, args: ["acp"] };
}