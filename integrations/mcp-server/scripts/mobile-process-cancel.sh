#!/usr/bin/env bash
set -euo pipefail
umask 077

fail() { printf 'QX_MOBILE_CANCEL_FAILED: %s\n' "$1" >&2; exit 1; }

token="${1-}"
[[ "$token" =~ ^[a-f0-9]{32}$ ]] || fail "invalid process token"
[[ -n "${HOME:-}" && -d "$HOME" && ! -L "$HOME" ]] || fail "Termux home must be a real directory"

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
if [[ -L "$cancel_file" || ( -e "$cancel_file" && ! -f "$cancel_file" ) ]]; then
  rmdir "$lock_dir"
  fail "unsafe cancellation marker"
fi
if [[ ! -e "$cancel_file" ]]; then
  (
    set -o noclobber
    : > "$cancel_file"
  )
  chmod 600 "$cancel_file"
fi

status="not-running"
had_pid_record=0
if [[ -L "$pid_file" || ( -e "$pid_file" && ! -f "$pid_file" ) ]]; then
  rmdir "$lock_dir"
  fail "unsafe process record"
fi
if [[ -f "$pid_file" ]]; then
  had_pid_record=1
  mapfile -t record < "$pid_file"
  [[ "${#record[@]}" -eq 4 ]] || { rmdir "$lock_dir"; fail "invalid process record"; }
  pid="${record[0]}"
  expected_start="${record[1]}"
  script="${record[2]}"
  runner="${record[3]}"
  [[ "$pid" =~ ^[0-9]+$ && "$expected_start" =~ ^[0-9]+$ ]] || { rmdir "$lock_dir"; fail "invalid process identity"; }
  [[ "$script" == /* && "$script" == */integrations/mcp-server/src/mobile-stdio.js ]] || { rmdir "$lock_dir"; fail "invalid recorded entrypoint"; }
  [[ "$runner" == /* && "$runner" == */integrations/mcp-server/scripts/mobile-process-runner.sh ]] || { rmdir "$lock_dir"; fail "invalid recorded runner"; }

  process_matches() {
    [[ -r "/proc/$pid/stat" && -r "/proc/$pid/cmdline" ]] || return 1
    local actual_start
    actual_start="$(sed 's/^.*) //' "/proc/$pid/stat" 2>/dev/null | awk '{print $20}' || true)"
    [[ "$actual_start" == "$expected_start" ]] || return 1
    tr '\0' '\n' < "/proc/$pid/cmdline" | grep -Fxq -- "$script" ||
      tr '\0' '\n' < "/proc/$pid/cmdline" | grep -Fxq -- "$runner"
  }

  if process_matches; then
    kill -TERM "$pid" 2>/dev/null || true
    status="term-sent"
    for _ in {1..60}; do
      process_matches || break
      sleep 0.1
    done
    if process_matches; then
      kill -KILL "$pid" 2>/dev/null || true
      status="kill-sent"
      for _ in {1..10}; do
        process_matches || break
        sleep 0.1
      done
    fi
    if process_matches; then
      rmdir "$lock_dir"
      printf 'QX_MOBILE_CANCEL_RESULT: process-still-present\n' >&2
      exit 2
    fi
  else
    status="stale-record"
  fi
  rm -f "$pid_file"
fi

if [[ "$had_pid_record" -eq 1 ]]; then rm -f "$cancel_file"; fi
rmdir "$lock_dir"
printf 'QX_MOBILE_CANCEL_RESULT: %s\n' "$status"
