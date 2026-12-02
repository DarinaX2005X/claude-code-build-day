@echo off
rem Re-render the Thaw demo film: picture (60 fps), sound, mux -> video\thaw-demo.mp4
rem Run from anywhere. Needs node, python (numpy, scipy), ffmpeg. Footage is already in video\footage.
rem To re-capture footage first (Thaw server running on 5317): render.cmd capture
setlocal
cd /d %~dp0..
if "%1"=="capture" (
  node video\src\capture.mjs landing || exit /b 1
  node video\src\capture.mjs build --max 60 || exit /b 1
  node video\src\capture.mjs article || exit /b 1
  node video\src\capture.mjs fail || exit /b 1
)
node video\src\mkfoot.mjs || exit /b 1
node video\src\render.mjs events || exit /b 1
python video\src\sound.py || exit /b 1
ffmpeg -y -loglevel error -i video\audio\mix_raw.wav -af loudnorm=I=-15:TP=-1.5:LRA=11 -ar 48000 video\audio\mix.wav || exit /b 1
node video\src\render.mjs frames --fps 60 --workers 6 --out video\out\frames60 --force || exit /b 1
ffmpeg -y -loglevel error -framerate 60 -i video\out\frames60\%%05d.jpg -i video\audio\mix.wav -vf scale=in_range=pc:out_range=tv,format=yuv420p -c:v h264_nvenc -preset p7 -rc vbr -b:v 3800k -maxrate 6000k -bufsize 8000k -profile:v high -c:a aac -b:a 192k -movflags +faststart video\thaw-demo.mp4 || exit /b 1
echo done: video\thaw-demo.mp4
