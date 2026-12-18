#!/bin/sh
# Holo Lab offline launcher for macOS / Linux / Raspberry Pi
cd "$(dirname "$0")"
python3 tools/get-model.py
( sleep 1; (xdg-open "http://localhost:8000/?tv&handsfree" || open "http://localhost:8000/?tv&handsfree") >/dev/null 2>&1 ) &
python3 -m http.server 8000
