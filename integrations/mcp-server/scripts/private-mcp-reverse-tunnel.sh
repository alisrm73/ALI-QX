#!/usr/bin/env bash
set -euo pipefail

fail() {
  printf 'ALI-QX private reverse tunnel: %s\n' "$1" >&2
  exit 2
}

require_value() {
  local name="$1"
  local value="\${!name-}"
  [[ -n "$value" ]] || fail "$name is required"
  [[ "$value" != *$'\n'* && "$value" != *$'\r'* ]] || fail "$name contains an invalid line break"
}

require_port() {
  local name="$1"
  local value="$2"
  [[ "$value" =~ ^[0-9]{1,5}$ ]] || fail "$name must be a numeric TCP port"
  (( value >= 1 && value <= 65535 )) || fail "$name is outside the TCP port range"
}

require_value QX_RELAY_SSH_HOST
require_value QX_RELAY_SSH_USER

relay_host="$QX_RELAY_SSH_HOST"
relay_user="$QX_RELAY_SSH_USER"
relay_port="\${QX_RELAY_SSH_PORT:-22}"
local_port="\${QX_MCP_PORT:-8765}"
remote_port="\${QX_RELAY_MCP_PORT:-$local_port}"
key_file="\${QX_RELAY_SSH_KEY:-$HOME/.ssh/ali-qx-relay}"
known_hosts="\${QX_RELAY_KNOWN_HOSTS:-$HOME/.ssh/known_hosts}"

[[ "$relay_host" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]] || fail "QX_RELAY_SSH_HOST must be a DNS name or IPv4 address"
[[ "$relay_user" =~ ^[A-Za-z0-9._-]+$ ]] || fail "QX_RELAY_SSH_USER contains invalid characters"
require_port QX_RELAY_SSH_PORT "$relay_port"
require_port QX_MCP_PORT "$local_port"
require_port QX_RELAY_MCP_PORT "$remote_port"
[[ "$local_port" == "$remote_port" ]] || fail "QX_MCP_PORT and QX_RELAY_MCP_PORT must match for local OAuth metadata discovery"

case "$key_file" in
  "$HOME"/.ssh/*) ;;
  *) fail "SSH private key must be stored under HOME/.ssh, outside the repository" ;;
esac
case "$known_hosts" in
  "$HOME"/.ssh/*) ;;
  *) fail "known_hosts must be stored under HOME/.ssh" ;;
esac

[[ -f "$key_file" && ! -L "$key_file" ]] || fail "SSH private key file is missing or is a symbolic link"
[[ -f "$known_hosts" && ! -L "$known_hosts" ]] || fail "Pinned known_hosts file is missing or is a symbolic link"
command -v ssh >/dev/null 2>&1 || fail "OpenSSH client is not installed"

chmod 600 "$key_file"

exec ssh -F /dev/null \
  -o BatchMode=yes \
  -o PasswordAuthentication=no \
  -o KbdInteractiveAuthentication=no \
  -o PubkeyAuthentication=yes \
  -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=yes \
  -o UpdateHostKeys=no \
  -o UserKnownHostsFile="$known_hosts" \
  -o GlobalKnownHostsFile=/dev/null \
  -o ClearAllForwardings=yes \
  -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=30 \
  -o ServerAliveCountMax=3 \
  -o ConnectTimeout=10 \
  -o RequestTTY=no \
  -o PermitLocalCommand=no \
  -o ControlMaster=no \
  -i "$key_file" \
  -p "$relay_port" \
  -N -T \
  -R "127.0.0.1:\${remote_port}:127.0.0.1:\${local_port}" \
  "\${relay_user}@\${relay_host}"
