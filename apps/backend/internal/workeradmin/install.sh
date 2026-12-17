#!/usr/bin/env bash
set -euo pipefail
umask 077
fail() { echo "$1" >&2; exit 1; }
[[ $(uname -sm) == 'Linux x86_64' && $EUID != 0 ]] || fail 'Use a dedicated non-root Linux x86-64 user.'
[[ ! -e $HOME/.kandev-worker/device.json ]] || fail 'Already paired. Run ~/.local/bin/kandev-worker run'
for tool in git curl sha256sum; do command -v "$tool" >/dev/null || fail "Install $tool"; done
/usr/bin/bwrap --unshare-user --ro-bind / / /usr/bin/true || fail 'Install bubblewrap and enable user namespaces on merged /usr Linux.'
if (echo >/dev/tcp/127.0.0.1/8765) 2>/dev/null; then fail 'Free local port 8765.'; fi
[[ $(df -Pk "$HOME" | awk 'END {print $4}') -gt 262144 ]] || fail 'Free at least 256 MiB in your home directory.'
bin="$HOME/.local/bin"
mkdir -p "$bin"
f=$(mktemp "$bin/.worker.XXXXXXXX")
trap 'rm -f "$f"' EXIT
curl -fsS --connect-timeout 15 --max-time 180 --proto '=https' --max-filesize 134217728 -o "$f" "$1/api/worker-relay/download/linux-amd64"
echo "$3  $f" | sha256sum -c -
chmod 700 "$f"
worker="$bin/kandev-worker"
if [[ -e $worker ]]; then
  cmp -s "$f" "$worker" || fail 'Back up the previous ~/.local/bin/kandev-worker first.'
else
  ln "$f" "$worker"
fi
name=$(hostname | LC_ALL=C tr -cd 'a-zA-Z0-9_.-' | cut -c1-64)
"$worker" pair --server "$1" --name "$name" --pairing "$2"
unit="$HOME/.config/systemd/user/kandev-worker.service"
if [[ -t 0 && ! -e $unit ]] && systemctl --user show-environment >/dev/null 2>&1; then
  read -r -p "Run as a user service at login? [y/N] " choice || choice=n
  if [[ $choice == y || $choice == Y ]]; then
    mkdir -p "$(dirname "$unit")"
    (set -C; cat >"$unit" <<'UNIT'
[Unit]
Description=Kandev worker
[Service]
ExecStart=%h/.local/bin/kandev-worker run
Restart=on-failure
RestartSec=15
[Install]
WantedBy=default.target
UNIT
    )
    if systemctl --user daemon-reload && systemctl --user enable --now kandev-worker.service; then exit 0; fi
    fail 'Check systemctl --user status kandev-worker.service'
  fi
fi
echo 'Restart with ~/.local/bin/kandev-worker run'
"$worker" run
