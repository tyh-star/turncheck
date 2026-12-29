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
if /i "%~1"=="rebuild" (
  if exist "target\turncheck.jar" del "target\turncheck.jar"
  shift
)
if not exist "target\turncheck.jar" (
  echo Building TurnCheck. This takes a minute the first time.
  call mvn -q -B -DskipTests package || exit /b 1
)

if not defined ANTHROPIC_API_KEY echo ANTHROPIC_API_KEY is not set: the app runs, but AI suggestions are unavailable.
echo TurnCheck: http://localhost:8080
"%JAVA_CMD%" -jar target\turncheck.jar %1 %2 %3 %4 %5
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
