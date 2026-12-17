#!/bin/sh
# AACPC binary installer for Linux and macOS.
# Usage: curl -fsSL https://aacpc.agentxis.com/install.sh | sh
# Environment: AACPC_VERSION (optional tag/version), AACPC_INSTALL_DIR (default ~/.local/bin)
set -eu

REPO="agentxis/aacpc"
BIN_NAME="aacpc"
INSTALL_DIR="${AACPC_INSTALL_DIR:-$HOME/.local/bin}"

os="$(uname -s | tr '[:upper:]' '[:lower:]')"
case "$os" in
  darwin) os="darwin" ;;
  linux) os="linux" ;;
  *) echo "不支持的操作系统: $os" >&2; exit 1 ;;
esac

arch="$(uname -m)"
case "$arch" in
  x86_64|amd64) arch="x64" ;;
  arm64|aarch64) arch="arm64" ;;
  *) echo "不支持的 CPU 架构: $arch" >&2; exit 1 ;;
esac

asset="${BIN_NAME}-${os}-${arch}"
if [ -n "${AACPC_VERSION:-}" ]; then
  version="${AACPC_VERSION#v}"
  tag="aacpc-v${version}"
  url="https://github.com/${REPO}/releases/download/${tag}/${asset}"
else
  url="https://github.com/${REPO}/releases/latest/download/${asset}"
fi

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

echo "下载 $url"
if command -v curl >/dev/null 2>&1; then
  curl -fL --retry 3 -o "$tmp_dir/$BIN_NAME" "$url"
elif command -v wget >/dev/null 2>&1; then
  wget -O "$tmp_dir/$BIN_NAME" "$url"
else
  echo "需要 curl 或 wget" >&2; exit 1
fi

chmod +x "$tmp_dir/$BIN_NAME"
mkdir -p "$INSTALL_DIR"
mv "$tmp_dir/$BIN_NAME" "$INSTALL_DIR/$BIN_NAME"

echo "已安装到 $INSTALL_DIR/$BIN_NAME"
if ! case ":$PATH:" in *":$INSTALL_DIR:"*) true ;; *) false ;; esac; then
  echo "提示：$INSTALL_DIR 不在 PATH 中，请将其加入 PATH。"
fi
"$INSTALL_DIR/$BIN_NAME" --version
