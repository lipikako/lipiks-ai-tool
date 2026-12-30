@echo off
echo stand-in agent ready in %CD%
:next
set "said="
set /p "said=> "
echo you said: %said%
if "%said%"=="quit" exit /b 0
goto next
