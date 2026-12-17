import { Streamdown } from "streamdown";

import { cn } from "../../lib/utils";
import { useTypewriter } from "./use-typewriter";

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
  const { text, typing } = useTypewriter(children, animate);
  const active = streaming || typing;

  return (
    <Streamdown
      mode={active ? "streaming" : "static"}
      caret={typing ? "block" : undefined}
      isAnimating={active}
      className={cn("min-w-0 text-sm leading-relaxed", className)}
    >
      {text}
    </Streamdown>
  );
}
