import { adminAuthorized } from '../../lib/owner.js';
import { json, originFromReq } from '../../lib/http.js';
import { runRecovery } from '../../lib/recovery.js';

// Botão "Enviar lembretes agora" do painel.
export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized' });
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  try {
    const r = await runRecovery({ origin: originFromReq(req) });
    if (!r.ok) return json(res, 503, { error: r.error, message: 'O envio de e-mail não está configurado' });
    return json(res, 200, { ...r, message: `${r.sent} lembrete(s) enviado(s) de ${r.checked} Pix pendente(s) entre 1h e 48h. Ignorados: ${r.skipped_student} já alunos, ${r.skipped_paid_later} pagaram depois, ${r.skipped_optout} descadastrados, ${r.skipped_recent} lembrados recentemente.` });
  } catch (err) {
    const missing = err?.code === '42P01' || err?.code === 'PGRST205';
    return json(res, 503, { error: 'recovery_failed', message: missing ? 'Tabela checkout_attempts não existe. Rode o SQL de docs/supabase/002_emails.sql' : 'Não foi possível enviar agora' });
  }
}
