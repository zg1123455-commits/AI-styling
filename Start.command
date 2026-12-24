#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=14)?0:1)'; then
  echo '请先安装 Node.js 22.14 或更新版本。'
  exit 1
fi
if [[ ! -x node_modules/.bin/next ]]; then
  npm ci
fi
echo '新版 LookMuse http://127.0.0.1:3000'
npm run dev
