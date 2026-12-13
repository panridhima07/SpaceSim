@echo off
rem Starts the Android16 emulator (if it is not already running), installs
rem Space Flight Builder if needed, opens it, and mirrors the screen with scrcpy.
rem Usage:  open-app.cmd            open the app
rem         open-app.cmd build      rebuild the APK first, then reinstall and open
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "AVD=Android16"
set "PKG=com.astra.spaceflightbuilder"
set "APK=%~dp0android\app\build\outputs\apk\debug\app-debug.apk"
if not defined ANDROID_HOME set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
set "ADB=%ANDROID_HOME%\platform-tools\adb.exe"
set "EMU=%ANDROID_HOME%\emulator\emulator.exe"

if not exist "%ADB%" (echo adb not found at "%ADB%". Set ANDROID_HOME. & exit /b 1)

if /i "%~1"=="build" (
  echo Building the APK...
  call npm run android:sync || exit /b 1
  pushd android
  call gradlew.bat assembleDebug || (popd & exit /b 1)
  popd
)

rem --- 1. Emulator -------------------------------------------------------
"%ADB%" start-server >nul 2>&1
set "RUNNING="
for /f "tokens=1,2" %%a in ('"%ADB%" devices') do if "%%b"=="device" set "RUNNING=%%a"
if defined RUNNING (
  echo Device already running: !RUNNING!
) else (
  echo Starting emulator %AVD% ^(headless, software GPU; the windowed mode does not boot on this PC^)...
  start "" /min "%EMU%" -avd %AVD% -no-window -gpu swiftshader_indirect -no-snapshot-save -no-boot-anim
  "%ADB%" wait-for-device
)

echo Waiting for Android to finish booting...
:waitboot
set "BOOT="
for /f %%a in ('"%ADB%" shell getprop sys.boot_completed 2^>nul') do set "BOOT=%%a"
if not "!BOOT!"=="1" (ping -n 4 127.0.0.1 >nul & goto waitboot)

rem --- 2. Install -------------------------------------------------------
set "INSTALLED="
for /f %%a in ('"%ADB%" shell pm list packages %PKG% 2^>nul') do set "INSTALLED=1"
if /i "%~1"=="build" set "INSTALLED="
if not defined INSTALLED (
  if not exist "%APK%" (echo No APK yet. Run:  open-app.cmd build & exit /b 1)
  echo Installing the app...
  "%ADB%" install -r "%APK%" || exit /b 1
)

rem --- 3. Open the app ---------------------------------------------------
"%ADB%" shell am force-stop %PKG%
"%ADB%" shell am start -n %PKG%/.MainActivity >nul
echo App opened.

rem --- 4. Show the screen ------------------------------------------------
tasklist /fi "imagename eq scrcpy.exe" 2>nul | find /i "scrcpy.exe" >nul && (echo Screen mirror already open. & exit /b 0)
set "SCRCPY="
for /f "delims=" %%a in ('where scrcpy 2^>nul') do if not defined SCRCPY set "SCRCPY=%%a"
if not defined SCRCPY for /f "delims=" %%a in ('dir /b /s "%LOCALAPPDATA%\Microsoft\WinGet\Packages\scrcpy.exe" 2^>nul') do if not defined SCRCPY set "SCRCPY=%%a"
if defined SCRCPY (
  start "" "!SCRCPY!" --window-title "Space Flight Builder" --stay-awake
) else (
  echo scrcpy not found, so there is no window to look at. Install it with:  winget install Genymobile.scrcpy
)
exit /b 0
