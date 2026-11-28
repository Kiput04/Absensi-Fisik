@echo off
cd /d "%~dp0"
title Absensi Latihan Fisik
echo Menyalakan server absensi...
npm start
echo.
echo Server berhenti. Tekan tombol apa saja untuk menutup jendela.
pause >nul
