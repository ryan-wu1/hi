#!/usr/bin/env bash
# One-command start (macOS/Linux): makes the venv, installs, seeds demo data, runs the app.
set -e
cd "$(dirname "$0")"
[ -d .venv ] || python3 -m venv .venv
source .venv/bin/activate
pip install -q -r requirements.txt
[ -f backend/canopy.db ] || python backend/seed.py
echo "CanopyQuest running at http://localhost:5000"
python backend/app.py
