export interface AgentPreset {
  id: string;
  name: string;
  description: string;
  command: string;
  args: string[];
  installHint?: string;
  npxPackage?: string;
}

/** Common ACP agents. Detection is best-effort; users can always add a custom command. */
export const AGENT_PRESETS: AgentPreset[] = [
  {
    id: "dsh",
    name: "DeepSeek Harness",
    description: "本机已安装的 dsh，使用内置 ACP 模式",
    command: "dsh",
    args: ["acp"],
  },
  {
    id: "opencode",
    name: "OpenCode",
    description: "开源编码 agent，原生 ACP",
    command: "opencode",
    args: [],
    installHint: "npm install -g opencode-ai",
  },
  {
    id: "claude-acp",
    name: "Claude Agent",
    description: "Anthropic Claude 的 ACP 适配器",
    command: "claude-acp",
    args: [],
    installHint: "npm install -g @agentclientprotocol/claude-agent-acp",
    npxPackage: "@agentclientprotocol/claude-agent-acp",
  },
  {
    id: "codex-acp",
    name: "Codex CLI",
    description: "OpenAI Codex 的 ACP 适配器",
    command: "codex-acp",
    args: [],
    installHint: "npm install -g @zed-industries/codex-acp",
    npxPackage: "@zed-industries/codex-acp",
  },
  {
    id: "gemini",
    name: "Gemini CLI",
    description: "Google Gemini CLI（ACP 实验模式）",
    command: "gemini",
    args: ["--experimental-acp"],
    installHint: "npm install -g @google/gemini-cli",
    npxPackage: "@google/gemini-cli",
  },
  {
    id: "qwen-code",
    name: "Qwen Code",
    description: "通义千问编码助手",
    command: "qwen-code",
    args: [],
    installHint: "npm install -g @qwen-code/qwen-code",
    npxPackage: "@qwen-code/qwen-code",
  },
];
