# Kraken AI — site, checkout e área de membros (v2)

Versão reorganizada em 30/10/2026. Para começar, dê dois cliques em **`iniciar.bat`** e escolha **1 · Testar agora** (modo demonstração: sem chaves, nada é cobrado).

## Páginas do site

| Endereço | O que é |
|---|---|
| `/vendas` | **Página de vendas** (benefícios, aulas, garantia, FAQ). Aponte os anúncios para cá |
| `/checkout` | Página de compra (Pix BravoPay) com aceite obrigatório dos termos |
| `/` | Área do aluno: e-mail → código de 6 dígitos → entra |
| `/members` | Área de membros (só logado): Início · Aulas · Downloads · Comunidade · Mentoria · Ajuda |
| `/admin` | Painel dos sócios (acessos, pedidos, lembrete de Pix) |
| `/admin/conteudo` | **Editor da área de membros**: aulas, executores, links, informações e aviso de aula nova |
| `/termos` | Termos de Uso (inclui isenção de responsabilidade) |
| `/privacidade` | Política de Privacidade (LGPD) |
| `/cookies` | Política de Cookies |

Atalhos: `/entrar` e `/login` levam para `/`; `/comprar` leva para `/checkout`; `/kraken`, `/lp` e `/oferta` levam para `/vendas`.

## Como o aluno entra

1. Ele paga o Pix no checkout.
2. A BravoPay avisa o site (webhook), o e-mail dele é liberado e enviamos um **código de 6 dígitos**.
3. Na própria tela de "pagamento aprovado" ele digita o código e entra. Também pode entrar depois em `/`, digitando o e-mail e pedindo um código novo.

Não existe senha. Só um código fica ativo por vez, cada código vale 15 minutos, e depois de 5 erros o código é cancelado.

## O que editar e onde

| Quero mudar... | Arquivo |
|---|---|
| Nome da empresa, CNPJ, e-mail e foro dos termos | `dist/legal-info.js` (**obrigatório antes de publicar**) |
| Textos dos termos/privacidade/cookies | `dist/termos.html`, `dist/privacidade.html`, `dist/cookies.html` |
| Preços e adicionais | `lib/checkout.js` |
| Textos e visual do checkout | `dist/checkout.html`, `dist/checkout.css`, `dist/checkout.js` |
| Página de entrada | `dist/index.html`, `dist/entry.js` |
| **Aulas, executores, links e informações da área de membros** | **Painel `/admin/conteudo`** (sem código). O arquivo `lib/member-content.js` vira só o padrão inicial |
| Pixel da Meta e Google Analytics | `dist/tracking-config.js` (cole os IDs) |
| Textos da página de vendas | `dist/vendas.html`, visual em `dist/vendas.css` |
| Aulas do Isaac | `lib/member-lessons.js` (entram sozinhas na aba Aulas) |
| Visual da área de membros | `dist/members.css`, `dist/app.js` |
| E-mail com o código | `lib/email.js` |
| Cabeçalho, rodapé, banner de cookies | `dist/site.css`, `dist/consent.js` |
| SEO (Google/WhatsApp) | `<head>` de cada página, `dist/robots.txt`, `dist/sitemap.xml`, `dist/assets/og-image.jpg` |

Se mudar o texto dos Termos ou da Privacidade, troque também a data em `TERMS_VERSION` (`lib/checkout.js`). Assim o aceite registrado em cada pedido aponta para a versão certa.

Mais detalhes: `docs/LEIA-PRIMEIRO.md`, `docs/ESTRUTURA.md` e `docs/CHECKLIST-PUBLICACAO.md`.

## Reforma da área de membros (nov/2026)

Seções novas: **Início** (trilha "Comece aqui" com 4 passos), **Aulas** (aceita link do Google Drive), **Downloads** (Kraken AI para Windows em destaque), **Comunidade** (chat entre alunos), **Mentoria** (chat fechado) e **Ajuda**.

Antes de publicar pela primeira vez:
1. No Supabase, abra **SQL Editor**, cole o arquivo `supabase/comunidade.sql` e clique em **Run**. Isso cria as tabelas do chat e da mentoria.
2. Em `/admin/conteudo` → Executores → "Kraken AI para Windows", cole o link do instalador (.exe no Google Drive ou MediaFire).
3. Para usar uma aula do Google Drive, cole o link do arquivo (`drive.google.com/file/d/.../view`) no campo de vídeo da aula. O arquivo no Drive precisa estar como "Qualquer pessoa com o link".

Mentoria: entra sozinho quem pagou R$ 250 ou mais em uma compra (mude com a variável `MENTORIA_MIN_CENTS`). Os sócios liberam ou bloqueiam outros alunos em `/admin` → Mentoria.
