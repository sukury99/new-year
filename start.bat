@echo off
chcp 65001 >nul
title Новогодняя Своя Игра 2027 — Сервер
cd /d "%~dp0"

echo.
echo ======================================================
echo   НОВОГОДНЯЯ СВОЯ ИГРА 2027 — ЗАПУСК (0 зависимостей)
echo ======================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ОШИБКА] Node.js не найден на этом ноутбуке!
  echo Установите Node.js LTS с сайта https://nodejs.org/ и запустите start.bat снова.
  pause
  exit /b 1
)

echo Запускаем сервер и открываем экран ТВ в браузере...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"
node server.js
pause
