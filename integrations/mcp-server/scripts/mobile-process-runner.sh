#!/usr/bin/env bash
set -euo pipefail
umask 077

fail() { printf 'QX_MOBILE_RUN_FAILED: %s\n' "$1" >&2; exit 1; }

token="${1-}"
script="${2-}"
[[ "$token" =~ ^[a-f0-9]{32}$ ]] || fail "invalid process token"
[[ "$script" == /* && "$script" == */integrations/mcp-server/src/mobile-stdio.js ]] || fail "invalid MCP entrypoint"
[[ -f "$script" && ! -L "$script" ]] || fail "MCP entrypoint must be a regular non-symlink file"
[[ -n "${HOME:-}" && -d "$HOME" && ! -L "$HOME" ]] || fail "Termux home must be a real directory"
[[ -n "${PREFIX:-}" && -x "$PREFIX/bin/node" ]] || fail "Termux Node executable is unavailable"

state="$HOME/.local/share/ali-qx/mobile-processes"
for directory in "$HOME/.local" "$HOME/.local/share" "$HOME/.local/share/ali-qx" "$state"; do
  if [[ -L "$directory" || ( -e "$directory" && ! -d "$directory" ) ]]; then
    fail "process state path contains a symlink or non-directory"
  fi
  mkdir -p "$directory"
done
chmod 700 "$state"

pid_file="$state/$token.pid"
cancel_file="$state/$token.cancel"
lock_dir="$state/$token.lock"

acquire_lock() {
  for _ in {1..100}; do
    if mkdir "$lock_dir" 2>/dev/null; then return 0; fi
    sleep 0.05
  done
  return 1
}

acquire_lock || fail "process control lock is busy"
if [[ -e "$cancel_file" || -L "$cancel_file" ]]; then
  rmdir "$lock_dir"
  rm -f "$cancel_file"
  exit 143
fi
if [[ -e "$pid_file" || -L "$pid_file" ]]; then
  rmdir "$lock_dir"
  fail "process token already exists"
fi

start_time="$(sed 's/^.*) //' "/proc/$$/stat" | awk '{print $20}')"
[[ "$start_time" =~ ^[0-9]+$ ]] || { rmdir "$lock_dir"; fail "cannot read process start time"; }
(
  set -o noclobber
  printf '%s\n%s\n%s\n%s\n' "$$" "$start_time" "$script" "$0" > "$pid_file"
)
chmod 600 "$pid_file"
rmdir "$lock_dir"

export QX_MOBILE_PROCESS_TOKEN="$token"
exec "$PREFIX/bin/node" "$script"
