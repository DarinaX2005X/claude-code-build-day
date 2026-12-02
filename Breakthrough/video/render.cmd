@echo off
rem Re-renders the Coalmine film from source: captures the real app, draws the film, synthesizes the sound, muxes.
rem Needs: Node 20+, npm install done in Breakthrough\, Python 3 with numpy and scipy, ffmpeg (set FFMPEG if not at the default path).
rem Run from the Breakthrough folder:  video\render.cmd
setlocal
cd /d "%~dp0.."
set PORT=4361
start "coalmine-film-app" /b node server\index.js
timeout /t 3 /nobreak >nul
set BASE=http://127.0.0.1:4361/
node video\src\capture.mjs || goto :stop
node video\src\render.mjs --stills 0.5 || goto :stop
python video\src\audio.py video\build\events.json video\build\mix.wav || goto :stop
node video\src\render.mjs --out video\coalmine-demo.mp4
:stop
for /f "tokens=5" %%p in ('netstat -ano ^| findstr "127.0.0.1:4361" ^| findstr LISTENING') do taskkill /pid %%p /f >nul
endlocal
