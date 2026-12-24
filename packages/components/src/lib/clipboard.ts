/**
 * 复制文本：安全上下文优先使用 Clipboard API，不可用或被拒绝时回退到
 * 临时 textarea + document.execCommand("copy")，并恢复原焦点与清理 DOM。
 */
export async function copyText(text: string): Promise<boolean> {
  let clipboard: Clipboard | undefined;
  try {
    clipboard =
      typeof navigator === "undefined" ? undefined : navigator.clipboard;
  } catch {
    clipboard = undefined;
  }
  if (clipboard && typeof clipboard.writeText === "function") {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      // 非安全上下文或权限被拒绝时继续尝试 execCommand 回退。
    }
  }
  return copyTextWithExecCommand(text);
}

function copyTextWithExecCommand(text: string): boolean {
  if (
    typeof document === "undefined" ||
    typeof document.execCommand !== "function"
  ) {
    return false;
  }
  const active = document.activeElement;
  const previousFocus = active instanceof HTMLElement ? active : null;
  const selection =
    typeof document.getSelection === "function"
      ? document.getSelection()
      : null;
  const previousRange =
    selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.setAttribute("aria-hidden", "true");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.left = "-9999px";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  document.body.appendChild(textarea);
  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
    previousFocus?.focus();
    if (selection) {
      selection.removeAllRanges();
      if (previousRange) selection.addRange(previousRange);
    }
  }
}
