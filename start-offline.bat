@echo off
rem Holo Lab offline launcher for Windows (needs Python: https://www.python.org)
cd /d "%~dp0"
python tools\get-model.py
start "" "http://localhost:8000/?tv&handsfree"
python -m http.server 8000
