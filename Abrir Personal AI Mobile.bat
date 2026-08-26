@echo off
set "PERSONAL_AI_MOBILE=%~dp0mobile"
set "ANDROID_STUDIO=%ProgramFiles%\Android\Android Studio\bin\studio64.exe"
if exist "%ANDROID_STUDIO%" (
  start "" "%ANDROID_STUDIO%" "%PERSONAL_AI_MOBILE%"
  exit /b 0
)
echo Instale o Android Studio e execute este atalho novamente.
pause
