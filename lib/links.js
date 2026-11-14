// Links que o aluno recebe depois da compra. Dá para trocar pela variável na Vercel sem mexer no código.
const WHATSAPP_PADRAO = 'https://chat.whatsapp.com/KuhZvAjwN0t5C3pReYi2Xt';

export function whatsappGroupUrl() {
  const value = (process.env.WHATSAPP_GROUP_URL || WHATSAPP_PADRAO).trim();
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'chat.whatsapp.com' ? url.origin + url.pathname : null;
  } catch { return null; }
}
