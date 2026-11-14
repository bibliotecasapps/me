@echo off
chcp 65001 >nul
title Login na Vercel
cd /d "%~dp0"
echo.
echo  Vai abrir o navegador: entre com jean.lucca@icloud.com e confirme.
echo.
call npx --yes vercel@latest login
echo.
echo  Pronto. Feche esta janela e volte ao iniciar.bat (opcao 8).
pause
