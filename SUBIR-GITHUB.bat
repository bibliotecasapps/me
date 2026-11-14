@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Subir para o GitHub - Kraken
echo.
echo  Subindo a area de membros para o GitHub (bibliotecasapps/me)
echo  Os videos, senhas e chaves ficam de fora.
echo.
where git >nul 2>nul
if errorlevel 1 (
  echo  O Git nao esta instalado neste PC.
  echo  Baixe e instale: https://git-scm.com/download/win  ^(Next, Next, Install^)
  echo  Depois rode este arquivo de novo.
  start https://git-scm.com/download/win
  pause
  exit /b
)
if not exist .git (
  git init
  git branch -M main
)
git config user.name >nul 2>nul || git config user.name "Kraken AI"
git config user.email >nul 2>nul || git config user.email "bibliotecasapps@users.noreply.github.com"
git add -A
git commit -m "Area de membros Kraken AI" >nul 2>nul
git branch -M main
git remote set-url origin https://github.com/bibliotecasapps/me.git 2>nul || git remote add origin https://github.com/bibliotecasapps/me.git
echo  Enviando... se abrir uma janela do GitHub, entre com a conta bibliotecasapps.
git push -u origin main
if errorlevel 1 (
  echo.
  echo  Nao deu certo. Confira se o repositorio me existe
  echo  na conta bibliotecasapps, e se voce entrou com essa conta.
) else (
  echo.
  echo  Pronto! Codigo no GitHub: https://github.com/bibliotecasapps/me
)
pause
