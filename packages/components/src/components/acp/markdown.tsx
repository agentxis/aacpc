import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
} from "react";
import { Streamdown, defaultComponents, type Components } from "streamdown";

import { useI18n } from "../../i18n";
import { copyText } from "../../lib/clipboard";
import { downloadTextFile } from "../../lib/download";
import { cn } from "../../lib/utils";
import { useTypewriter } from "./use-typewriter";

const DefaultCode = defaultComponents.code;
type DefaultCodeProps = ComponentProps<typeof DefaultCode>;

const FEEDBACK_DURATION_MS = 2000;

const LANGUAGE_EXTENSIONS: Record<string, string> = {
  bash: "sh",
  c: "c",
  "c++": "cpp",
  "c#": "cs",
  cpp: "cpp",
  csharp: "cs",
  css: "css",
  go: "go",
  html: "html",
  java: "java",
  javascript: "js",
  js: "js",
  json: "json",
  jsx: "jsx",
  kotlin: "kt",
  markdown: "md",
  md: "md",
  php: "php",
  plaintext: "txt",
  py: "py",
  python: "py",
  rb: "rb",
  ruby: "rb",
  rust: "rs",
  sh: "sh",
  sql: "sql",
  swift: "swift",
  text: "txt",
  ts: "ts",
  tsx: "tsx",
  typescript: "ts",
  txt: "txt",
  xml: "xml",
  yaml: "yaml",
  yml: "yml",
  zsh: "sh",
};

function extractCodeText(node: unknown, children: unknown): string {
  const element = node as { children?: unknown[] } | undefined;
  if (Array.isArray(element?.children)) {
    const text = element.children
      .map((child) => {
        if (child && typeof child === "object" && "value" in child) {
          const value = (child as { value?: unknown }).value;
          return typeof value === "string" ? value : "";
        }
        return "";
      })
      .join("");
    if (text) return text;
  }
  if (typeof children === "string") return children;
  if (Array.isArray(children)) {
    return children
      .filter((child): child is string => typeof child === "string")
      .join("");
  }
  return "";
}

function extractLanguage(className: unknown, node: unknown): string {
  const nodeProps = (
    node as { properties?: { className?: unknown } } | undefined
  )?.properties;
  const nodeClass = Array.isArray(nodeProps?.className)
    ? nodeProps.className.join(" ")
    : typeof nodeProps?.className === "string"
      ? nodeProps.className
      : "";
  const source =
    typeof className === "string" ? `${className} ${nodeClass}` : nodeClass;
  const match = /language-([^\s]+)/.exec(source);
  return match?.[1] ?? "";
}

function codeFileName(language: string): string {
  const normalized = language.trim().toLowerCase();
  const extension =
    LANGUAGE_EXTENSIONS[normalized] ??
    (/^[a-z0-9]+$/.test(normalized) ? normalized : "txt");
  return `file.${extension}`;
}

function AcpCode(props: DefaultCodeProps) {
  const dataBlock = (props as Record<string, unknown>)["data-block"];
  if (!dataBlock) {
    return <DefaultCode {...props} />;
  }
  return <AcpCodeBlock {...props} />;
}

function AcpCodeBlock(props: DefaultCodeProps) {
  const { t } = useI18n();
  const [feedback, setFeedback] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);
  const rawProps = props as Record<string, unknown>;
  const code = extractCodeText(rawProps.node, rawProps.children);
  const language = extractLanguage(rawProps.className, rawProps.node);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const showFeedback = (message: string) => {
    if (!mounted.current) return;
    setFeedback(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (mounted.current) setFeedback(null);
    }, FEEDBACK_DURATION_MS);
  };

  const handleClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    const copyButton = target.closest(
      '[data-streamdown="code-block-copy-button"]',
    );
    const downloadButton = target.closest(
      '[data-streamdown="code-block-download-button"]',
    );
    if (!copyButton && !downloadButton) return;
    // 接管 Streamdown 内置复制/下载按钮：复制走 copyText 回退，下载延迟释放 Blob URL。
    event.preventDefault();
    event.stopPropagation();
    if (copyButton) {
      void copyText(code).then((ok) => {
        showFeedback(ok ? t("acp.code.copied") : t("acp.code.copyFailed"));
      });
      return;
    }
    const ok = downloadTextFile(codeFileName(language), code);
    showFeedback(ok ? t("acp.code.downloaded") : t("acp.code.downloadFailed"));
  };

  return (
    <div
      className="relative whitespace-normal"
      onClickCapture={handleClickCapture}
    >
      <DefaultCode {...props} />
      {feedback ? (
        <span
          role="status"
          className="pointer-events-none absolute end-3 top-10 z-20 rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow"
        >
          {feedback}
        </span>
      ) : null}
    </div>
  );
}

const MARKDOWN_COMPONENTS: Components = {
  code: AcpCode,
};

export function AcpMarkdown({
  children,
  streaming = false,
  animate = false,
  className,
}: {
  children: string;
  streaming?: boolean;
  animate?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const { text, typing } = useTypewriter(children, animate);
  const active = streaming || typing;
  const translations = useMemo(
    () => ({
      copyCode: t("acp.code.copy"),
      downloadFile: t("acp.code.download"),
      copied: t("acp.code.copied"),
    }),
    [t],
  );

  return (
    <Streamdown
      mode={active ? "streaming" : "static"}
      caret={typing ? "block" : undefined}
      isAnimating={active}
      className={cn("min-w-0 text-sm leading-relaxed", className)}
      components={MARKDOWN_COMPONENTS}
      translations={translations}
    >
      {text}
    </Streamdown>
  );
}
