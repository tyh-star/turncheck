@echo off
rem Builds TurnCheck the first time, then starts it at http://localhost:8080
setlocal
cd /d "%~dp0"

set "JAVA_CMD="
if defined JAVA_HOME call :try "%JAVA_HOME%"
for /d %%J in ("%USERPROFILE%\.jdks\*" "%ProgramFiles%\Microsoft\jdk-*" "%ProgramFiles%\Eclipse Adoptium\jdk-*" "%ProgramFiles%\Java\jdk-*") do call :try "%%~J"
if not defined JAVA_CMD (
  echo TurnCheck needs Java 21 or newer. Install a JDK, or set JAVA_HOME to one.
  exit /b 1
)

rem "start.cmd rebuild" builds again after a code change.
rem Anything else is passed on exactly as it was typed, because cmd splits arguments at an equals sign.
set "ARGS=%*"
if /i not "%~1"=="rebuild" goto build
set "ARGS=%ARGS:~7%"
if exist "target\turncheck.jar" del "target\turncheck.jar"
if exist "target\turncheck.jar" (
  echo TurnCheck is still running. Stop it first, then rebuild.
  exit /b 1
)

:build
if not exist "target\turncheck.jar" (
  echo Building TurnCheck. This takes a minute the first time.
  where mvn >nul 2>nul || (echo Building needs Maven and Node.js on the PATH. See README.md. & exit /b 1)
  call mvn -q -B -DskipTests package || exit /b 1
)

if not defined ANTHROPIC_API_KEY echo ANTHROPIC_API_KEY is not set: the app runs, but AI suggestions are unavailable.
rem "start.cmd evaluate cases.csv" and "start.cmd check-photos folder" write predictions instead of starting the app.
if /i not "%~1"=="evaluate" if /i not "%~1"=="check-photos" echo TurnCheck: http://localhost:8080
"%JAVA_CMD%" -jar target\turncheck.jar %ARGS%
exit /b %errorlevel%

:try
if defined JAVA_CMD exit /b 0
if not exist "%~1\release" exit /b 0
for /f "tokens=2 delims==." %%V in ('findstr /b "JAVA_VERSION=" "%~1\release"') do (
  if %%~V GEQ 21 (
    set "JAVA_CMD=%~1\bin\java.exe"
    set "JAVA_HOME=%~1"
  )
)
exit /b 0
