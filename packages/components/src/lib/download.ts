/** 延迟释放 Blob URL，避免部分浏览器在下载尚未开始时被同步回收。 */
export const OBJECT_URL_REVOKE_DELAY_MS = 1000;

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = "text/plain",
): boolean {
  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return false;
  }
  let url: string | undefined;
  try {
    url = URL.createObjectURL(new Blob([content], { type: mimeType }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return true;
  } catch {
    return false;
  } finally {
    if (url) {
      const revokeUrl = url;
      setTimeout(
        () => URL.revokeObjectURL(revokeUrl),
        OBJECT_URL_REVOKE_DELAY_MS,
      );
    }
  }
}
