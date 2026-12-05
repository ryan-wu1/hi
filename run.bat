@echo off
REM One-command start (Windows): makes the venv, installs, seeds demo data, runs the app.
cd /d %~dp0
if not exist .venv python -m venv .venv
call .venv\Scripts\activate
pip install -q -r requirements.txt
if not exist backend\canopy.db python backend\seed.py
echo CanopyQuest running at http://localhost:5000
python backend\app.py
