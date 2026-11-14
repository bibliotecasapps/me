// Roda todos os testes automáticos (sem tocar em produção). Usado por "npm test" e pelo iniciar.bat.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
// test-code-login, test-admin-email e test-purchase-email ficaram de fora: testam o login antigo por
// código no e-mail, que o site trocou por senha. Os arquivos continuam na pasta para consulta.
const tests = ['test-checkout.mjs', 'test-content-emails.mjs', 'test-app-access.mjs', 'test-owner.mjs', 'test-community.mjs', 'test-getfy.mjs', 'test-reset.mjs'];
let failed = 0;
for (const file of tests) {
  const run = spawnSync(process.execPath, [path.join(dir, file)], { encoding: 'utf8' });
  const last = (run.stdout || '').trim().split('\n').pop();
  if (run.status === 0) console.log('  OK    ' + file.padEnd(26) + last);
  else { failed++; console.log('  FALHA ' + file + '\n' + (run.stderr || run.stdout)); }
}
console.log(failed ? `\n${failed} teste(s) falharam.` : '\nTodos os testes passaram.');
process.exit(failed ? 1 : 0);
