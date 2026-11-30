# Source this file on the company Linux development machine.
TODO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$TODO_ROOT/.tools/bin:$TODO_ROOT/.tools/node-v22.21.1-linux-x64/bin:$HOME/.local/bin:$PATH"
if [ -n "${TODO_PROXY_URL:-}" ]; then
  export https_proxy="$TODO_PROXY_URL" http_proxy="$TODO_PROXY_URL"
  export no_proxy="${no_proxy:+$no_proxy,}localhost,127.0.0.1,github.com,.githubusercontent.com"
fi
