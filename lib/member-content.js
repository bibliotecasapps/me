// ==========================================================================
//  CATÁLOGO DA ÁREA DE MEMBROS — tudo o que o aluno vê fica neste arquivo.
//
//  Abas:  Início · Aulas · Downloads · Comunidade · Mentoria · Ajuda
//
//  • AULAS ........ vídeos, agrupados por trilha (as aulas do Isaac ficam em
//                   lib/member-lessons.js e entram aqui automaticamente)
//  • EXECUTORES ... programas que o aluno instala para rodar a Kraken
//  • LINKS ........ todos os links externos e arquivos, por categoria
//                   (os links dos executores entram aqui automaticamente)
//  • INFORMACOES .. primeiros passos, avisos e perguntas frequentes
//
//  Regras:
//  - "id" precisa ser único e sem espaços (é usado no endereço e no progresso).
//  - Link vazio ('') aparece como "Em breve".
//  - Aula: "src" pode ser um vídeo local (assets/videos/...) ou um link do Google Drive
//    (drive.google.com/file/d/ID/view) — o Drive abre dentro do player.
//  - Vídeos locais ficam em dist/assets/videos/... e só abrem para alunos logados.
//  - Arquivos em /assets/downloads/... também são protegidos.
// ==========================================================================
import { ISAAC_LESSONS } from './member-lessons.js';

export const AULAS = [
  {
    id: 'comece',
    titulo: 'Comece por aqui',
    descricao: 'Tutoriais curtos para instalar a Kraken e fazer o primeiro projeto. Assista nesta ordem.',
    itens: [
      { id: 'principal', numero: '01', titulo: 'Tutorial: instale e use a Kraken', descricao: 'Do download do instalador ao primeiro projeto', src: 'https://drive.google.com/file/d/1YGnX9Cwc7L_8sGugXJrIaXb04q8ovDGm/view', poster: '', duracao: '' },
      { id: 'mobile', numero: '02', titulo: 'Kraken no celular', descricao: 'Como usar a Kraken pelo navegador do celular', src: 'assets/videos/mobile/index.m3u8', poster: 'assets/videos/mobile/poster.jpg', duracao: '3:07' }
    ]
  },
  {
    id: 'isaac',
    titulo: 'Aulas com Isaac',
    instrutor: 'Isaac · Dev e especialista em IA',
    descricao: 'Aulas completas, gravadas, com explicações passo a passo.',
    itens: ISAAC_LESSONS.map(aula => ({
      id: aula.id, numero: aula.number, titulo: aula.title, descricao: aula.instructor,
      src: aula.src, poster: aula.poster, duracao: aula.duration
    }))
  }
];

// tipo: 'protegido' = Kraken App (exige a senha do app, bloco especial)
// status: 'disponivel' | 'em-breve'
export const EXECUTORES = [
  {
    // Programa principal. O link do instalador fica no Google Drive (arquivo grande demais para o site).
    id: 'kraken-desktop', destaque: true, titulo: 'Kraken AI para Windows', sistema: 'Windows 10 e 11 · 64 bits',
    versao: '1.17.0', status: 'disponivel', fonte: 'Google Drive',
    descricao: 'O programa da Kraken com interface própria. Baixe, rode o instalador e abra o Kraken pelo menu Iniciar.',
    url: 'https://drive.google.com/file/d/1KjWGE9cVYRtYuHbRB4QUQdtZLD_qpi9-/view',
    tutorial: 'https://drive.google.com/file/d/1YGnX9Cwc7L_8sGugXJrIaXb04q8ovDGm/view'
  },
  {
    // Versão gratuita: liberada para todo aluno, sem comprovante.
    id: 'kraken-desktop-antigo', livre: true, titulo: 'Kraken AI 0.6.5 · versão gratuita', sistema: 'Windows 10 e 11 · 64 bits',
    versao: '0.6.5', status: 'disponivel', fonte: 'Google Drive',
    descricao: 'Versão liberada para todos os alunos, sem comprovante. Baixe, rode o instalador e abra pelo menu Iniciar.',
    url: 'https://drive.google.com/file/d/1jsoAlwQGzZZsHbRDLSS53jH8HUlhHu9L/view'
  },
  {
    id: 'antigravity', titulo: 'Antigravity', sistema: 'Windows · 64 bits', status: 'em-breve',
    descricao: 'Plataforma para usar a Kraken. O link será publicado aqui.', url: ''
  },
];

// Cada link: { titulo, descricao, url, fonte, download? }
export const LINKS = [
  {
    id: 'aulas', titulo: 'Aulas e gravações', descricao: 'Pastas com as aulas fora da plataforma.',
    itens: [
      { titulo: 'Aulas no Google Drive', descricao: 'Pasta com as gravações', fonte: 'Google Drive', url: 'https://drive.google.com/drive/folders/1yvQxG2vWAUAfqWIDIXvx64OuPFJ__yXY?usp=sharing' }
    ]
  },
  {
    id: 'arquivos', titulo: 'Arquivos da Kraken', descricao: 'Skill, materiais do plano e arquivos de configuração.',
    itens: [
      { titulo: 'Kraken Skill (kraken.md) – celular e navegador', descricao: 'Arquivo .md para usar a Kraken no celular e no navegador', fonte: 'Download protegido', url: '/assets/downloads/kraken-skill-celular-navegador.md', download: true },
      { titulo: 'Kraken Agente · materiais do plano', descricao: 'Pasta com os materiais do agente', fonte: 'Google Drive', url: 'https://drive.google.com/drive/folders/1IVkPzI7Z6hxHl6BvN5D_SsWvsmabJD6_?' }
    ]
  },
  {
    id: 'bonus', titulo: 'Bônus', descricao: 'Conteúdos extras incluídos no seu acesso.',
    itens: [
      { titulo: 'Pasta de bônus', descricao: 'Arquivos extras', fonte: 'MediaFire', url: 'https://www.mediafire.com/folder/p299q47n9y1k3/Kraken+Bonus' }
    ]
  }
  // O grupo "Executores" é montado automaticamente a partir de EXECUTORES.
];

export const INFORMACOES = {
  // Trilha "Comece aqui" (aparece no Início, com barra de progresso)
  passos: [
    { titulo: 'Instale o Kraken AI', descricao: 'Baixe o instalador para Windows e abra o programa uma vez.', aba: 'downloads', acao: 'download' },
    { titulo: 'Assista à aula de boas-vindas', descricao: '"Kraken na prática" mostra o caminho completo em 11 minutos.', aba: 'aulas', aulaId: 'principal', acao: 'aula' },
    { titulo: 'Rode seu primeiro comando', descricao: 'Copie um comando pronto, cole no Kraken e veja o projeto nascer.', aba: 'inicio', acao: 'gatilho' },
    { titulo: 'Apresente-se na comunidade', descricao: 'Diga seu nome e o que quer criar. Os outros alunos ajudam.', aba: 'comunidade', acao: 'comunidade' }
  ],
  // Comandos prontos para colar no Kraken (troque o que está entre colchetes)
  gatilhos: [
    { titulo: 'Meu primeiro site', texto: 'Crie um site de uma página para [nome do meu negócio], que vende [o que eu vendo] em [minha cidade]. Quero: um topo com o nome e uma frase forte, uma seção com 3 benefícios, fotos de exemplo, depoimentos e um botão de WhatsApp para o número [meu número]. Use cores escuras e elegantes, deixe pronto para celular e me explique como abrir o site no navegador.' },
    { titulo: 'Página de vendas', texto: 'Crie uma página de vendas para o produto [nome do produto], que custa [preço] e resolve [problema do cliente]. Inclua: título chamativo, vídeo ou imagem de destaque, lista do que a pessoa recebe, garantia de 7 dias, perguntas frequentes e um botão de compra que leva para [link do pagamento]. Escreva os textos em português simples.' },
    { titulo: 'Arrumar meu projeto', texto: 'Analise o projeto desta pasta, me diga em tópicos curtos o que ele faz e liste os 5 problemas mais importantes (erros, partes lentas ou confusas). Depois corrija um por um, me mostrando o que mudou em cada passo.' }
  ],
  avisos: [
    'Seu acesso é pessoal. Compartilhar a conta, vídeos ou arquivos pode levar ao bloqueio do acesso.',
    'Na comunidade, seja respeitoso. Não publique senhas, dados pessoais ou links suspeitos.',
    'Links do Google Drive e do MediaFire abrem em uma nova aba, fora da plataforma.',
    'Resultados gerados por IA podem conter erros. Revise antes de publicar ou entregar a clientes.'
  ],
  perguntas: [
    { p: 'Como instalo o Kraken AI?', r: 'Em Downloads, clique em "Baixar para Windows". Abra o arquivo baixado e siga o instalador. Se o Windows mostrar um aviso azul, clique em "Mais informações" e depois em "Executar assim mesmo".' },
    { p: 'O vídeo não carrega.', r: 'Atualize a página. Aulas do Google Drive abrem dentro do player; se não abrirem, use o botão "Abrir no Drive". Prefira Chrome ou Edge atualizados.' },
    { p: 'Como entro na mentoria?', r: 'A mentoria é liberada para quem tem o plano de mentoria ou é liberado pela equipe. Se você comprou e não aparece, fale com o suporte com o e-mail da compra.' },
    { p: 'Os outros alunos veem meu e-mail?', r: 'Não. Na comunidade e na mentoria aparece só o nome que você escolher. Só a equipe Kraken vê o e-mail, para dar suporte.' },
    { p: 'Posso usar pelo celular?', r: 'Sim. A área de membros funciona no navegador do celular. Para rodar a Kraken pelo celular, veja a aula "Kraken no celular".' },
    { p: 'Como peço reembolso?', r: 'Em até 7 dias da compra, escreva para o atendimento com o e-mail da compra. Veja as condições nos Termos de Uso.' }
  ]
};
