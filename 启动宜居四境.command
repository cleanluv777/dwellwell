#!/bin/zsh
set -eu
cd -- "${0:A:h}"
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  echo '请安装 Node.js 24 LTS，或使用本机已有的 node 运行 scripts/serve.mjs。'
  exit 1
fi
exec node scripts/serve.mjs --open
