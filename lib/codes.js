import { createHash } from 'node:crypto';

// Regras do código de 6 dígitos enviado por e-mail.
export const CODE_TTL_MINUTES = 15;
export const CODE_WINDOW_MINUTES = 15;
export const CODE_MAX_FAILS_PER_EMAIL = 5;   // depois disso o código atual é cancelado
export const CODE_MAX_FAILS_PER_IP = 20;

// Chave curta e estável por e-mail para o registro de tentativas (não grava o e-mail em claro).
export function codeFailReason(email) {
  return 'code_wrong:' + createHash('sha256').update(String(email).toLowerCase()).digest('hex').slice(0, 16);
}

// Cancela todos os códigos ainda válidos de um e-mail. Usado antes de emitir um novo
// código (só um código fica ativo por vez) e quando o limite de erros é atingido.
export async function retireActiveCodes(db, email) {
  const nowIso = new Date().toISOString();
  const { error } = await db.from('magic_tokens')
    .update({ used_at: nowIso })
    .eq('email', email)
    .is('used_at', null)
    .gt('expires_at', nowIso);
  if (error) throw error;
}
