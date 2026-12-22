#!/bin/sh
# Makes Tapboard start by itself on a Raspberry Pi or other Linux computer.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
python=$(command -v python3) || { echo "Install Python 3 first."; exit 1; }
"$python" -c 'import sys; sys.exit(sys.version_info < (3, 8))' || { echo "Python 3.8 or newer is needed."; exit 1; }
command -v systemctl >/dev/null || { echo "No systemd here. Run: python3 server.py"; exit 1; }
case "$here" in *[[:space:]%\"]*) echo "Move this folder somewhere without spaces in its path, then try again."; exit 1;; esac
[ "$(id -u)" -ne 0 ] || { echo "Run this as your normal user, without sudo."; exit 1; }
sudo tee /etc/systemd/system/tapboard.service >/dev/null <<UNIT
[Unit]
Description=Tapboard beer list
Wants=network-online.target
After=network-online.target

[Service]
User=$(id -un)
WorkingDirectory=$here
ExecStart=$python $here/server.py
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable tapboard
sudo systemctl restart tapboard
sleep 3
sudo journalctl -u tapboard -n 8 --no-pager -o cat
