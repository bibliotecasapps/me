@echo off
chcp 65001 >nul
title Kraken AI - Painel do projeto
cd /d "%~dp0"

if exist "v01.tar" (
  echo.
  echo  Preparando os videos das aulas pela primeira vez, aguarde...
  for %%f in (v*.tar videos-*.tar) do (
    tar -xf "%%f"
    if errorlevel 1 (
      echo  [!] Erro ao abrir %%f. Avise o Claude.
      pause
      exit /b 1
    )
    del "%%f"
  )
  echo  Videos prontos.
)

:checar_node
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [!] Node.js nao encontrado.
  echo      Instale a versao LTS em https://nodejs.org e abra este arquivo de novo.
  echo.
  start "" https://nodejs.org/pt-br/download
  pause
  exit /b 1
)
for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 22 (
  echo.
  echo  [!] Seu Node.js e a versao %NODE_MAJOR%. O projeto precisa da 22 ou mais nova.
  echo      Atualize em https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules\@supabase\supabase-js" (
  echo.
  echo  Instalando dependencias pela primeira vez...
  call npm install
  if errorlevel 1 (
    echo  [!] Falha no npm install. Confira sua internet e tente de novo.
    pause
    exit /b 1
  )
)

if not exist ".env.local" (
  if exist ".env.example" (
    copy ".env.example" ".env.local" >nul
  ) else (
    type nul > ".env.local"
  )
  echo.
  echo  Criei o arquivo .env.local vazio. Ele so e usado na opcao 2.
  echo  Para testar sem chaves, use a opcao 1.
)

:menu
echo.
echo  ===============================================
echo               KRAKEN AI  -  PROJETO
echo  ===============================================
echo   1  TESTAR AGORA  (modo demonstracao)
echo      sem chaves, nada e cobrado, codigos na tela
echo   2  Abrir o site com as chaves reais (.env.local)
echo   3  Rodar os testes automaticos
echo   4  Editar as chaves (.env.local)
echo   5  Editar dados da empresa (termos e LGPD)
echo   6  Editar aulas, executores, links e informacoes
echo   7  Publicar PREVIA na Vercel
echo   8  Publicar em PRODUCAO na Vercel
echo   9  Reinstalar dependencias
echo   0  Sair
echo  ===============================================
set "op="
set /p op="  Escolha uma opcao e aperte Enter: "

if "%op%"=="1" goto demo
if "%op%"=="2" goto site
if "%op%"=="3" goto testes
if "%op%"=="4" goto chaves
if "%op%"=="5" goto empresa
if "%op%"=="6" goto conteudo
if "%op%"=="7" goto previa
if "%op%"=="8" goto producao
if "%op%"=="9" goto reinstalar
if "%op%"=="0" exit /b 0
echo  Opcao invalida.
goto menu

:demo
echo.
echo  Modo demonstracao em http://localhost:3000
echo  - Aluno pronto: aluno@demo.com  (o codigo aparece em http://localhost:3000/demo)
echo  - Senha do Kraken App: demo-senha-123
echo  - Codigo do painel admin: 1234567890123456
echo  Feche a janela "Kraken AI - demonstracao" para parar.
start "Kraken AI - demonstracao" cmd /k "node scripts\dev-server.mjs --demo"
timeout /t 2 /nobreak >nul
start "" http://localhost:3000/demo
start "" http://localhost:3000/checkout
goto menu

:site
echo.
echo  ATENCAO: com as chaves reais, Pix, e-mail e banco sao DE VERDADE.
echo  Abrindo http://localhost:3000 ... (feche a janela do servidor para parar)
start "Kraken AI - servidor local" cmd /k "node scripts\dev-server.mjs"
timeout /t 2 /nobreak >nul
start "" http://localhost:3000/checkout
goto menu

:conteudo
start "" notepad "lib\member-content.js"
goto menu

:testes
echo.
call npm test
pause
goto menu

:chaves
start "" notepad ".env.local"
goto menu

:empresa
start "" notepad "dist\legal-info.js"
goto menu

:previa
echo.
echo  Publicando uma PREVIA (nao afeta o site oficial).
echo  Na primeira vez a Vercel pede login e para vincular ao projeto kraken-membros.
echo  IMPORTANTE: copie a pasta dist\assets\videos do pacote completo antes de publicar.
if not exist "dist\assets\videos" echo  [!] ATENCAO: dist\assets\videos NAO existe. Os videos nao vao abrir nesta versao.
call npx vercel@latest
pause
goto menu

:producao
echo.
if not exist "dist\assets\videos" (
  echo  [!] dist\assets\videos NAO existe. Publicar assim quebra os videos dos alunos.
  echo      Copie a pasta de videos do pacote completo e tente de novo.
  pause
  goto menu
)
echo  Isto atualiza o SITE OFICIAL que os alunos usam.
echo  Antes: rode os testes (opcao 3) e confira a previa (opcao 7).
set "conf="
set /p conf="  Digite PUBLICAR para confirmar: "
if /i not "%conf%"=="PUBLICAR" (
  echo  Cancelado.
  goto menu
)
call npm test
if errorlevel 1 (
  echo  [!] Testes falharam. Publicacao cancelada.
  pause
  goto menu
)
call npx vercel@latest --prod
pause
goto menu

:reinstalar
call npm install
pause
goto menu
