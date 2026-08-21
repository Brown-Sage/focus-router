#!/usr/bin/env bash
# Focus Router helper installer. Must run as root (via pkexec/sudo).
# Usage: install.sh <electron-binary> <helper.js> <token>
set -euo pipefail

ELECTRON_BIN="$1"
HELPER_SRC="$2"
TOKEN="$3"

DEST_DIR="/opt/focus-router"
UNIT="/etc/systemd/system/focus-router-helper.service"

mkdir -p "$DEST_DIR"
install -m 755 "$HELPER_SRC" "$DEST_DIR/helper.js"

cat >"$UNIT" <<EOF
[Unit]
Description=Focus Router privileged DNS helper
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/env ELECTRON_RUN_AS_NODE=1 ${ELECTRON_BIN} ${DEST_DIR}/helper.js
Environment=FOCUS_ROUTER_TOKEN=${TOKEN}
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable focus-router-helper.service
systemctl restart focus-router-helper.service

echo "Focus Router helper installed and started."
