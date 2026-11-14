(() => {
  const form = document.querySelector('#premium-app-form');
  if (!form) return;
  const password = document.querySelector('#premium-app-password');
  const status = document.querySelector('#app-access-status');
  const resources = document.querySelector('#premium-app-resources');
  const command = document.querySelector('#premium-app-command');
  const showPassword = document.querySelector('#toggle-app-password');
  let busy = false;
  function message(text, tone = '') { status.textContent = text; status.dataset.tone = tone; }
  function lockForm() {
    form.hidden = false; resources.hidden = true;
    command.textContent = '';
    document.querySelector('#premium-app-command-wrap').hidden = true;
  }
  function render(data) {
    for (const control of form.querySelectorAll('input,button')) control.disabled = !data.ready;
    if (!data.ready) {
      form.hidden = false; resources.hidden = true;
      message('O download do app está sendo preparado'); return;
    }
    if (!data.unlocked) { lockForm(); message('Já adquiriu o app? Libere seu download com a senha'); return; }
    form.hidden = true; resources.hidden = false; password.value = '';
    password.type = 'password'; showPassword.textContent = 'Mostrar'; showPassword.setAttribute('aria-pressed', 'false');
    message('');
    command.textContent = typeof data.command === 'string' ? data.command : '';
    document.querySelector('#premium-app-command-wrap').hidden = !command.textContent;
  }
  async function request(body) {
    const response = await fetch('/api/app-access', { method: body ? 'POST' : 'GET',
      credentials: 'same-origin', cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Não foi possível verificar o acesso ao app');
    return data;
  }
  showPassword.addEventListener('click', () => {
    const showing = password.type === 'password'; password.type = showing ? 'text' : 'password';
    showPassword.textContent = showing ? 'Ocultar' : 'Mostrar'; showPassword.setAttribute('aria-pressed', String(showing));
  });
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (busy) return; busy = true;
    const submit = form.querySelector('[type="submit"]'); submit.disabled = true;
    message('Verificando senha do app');
    try { render(await request({ password: password.value })); }
    catch (error) { password.value = ''; message(error.message, 'warn'); password.focus(); }
    finally { busy = false; submit.disabled = false; }
  });
  document.querySelector('#lock-app-access').addEventListener('click', async event => {
    const button = event.currentTarget; button.disabled = true;
    try { await request({ action: 'lock' }); lockForm(); message('Acesso ao app bloqueado'); }
    catch (error) { message(error.message, 'warn'); }
    finally { button.disabled = false; }
  });
  document.querySelector('#copy-app-command').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(command.textContent); message('Comando copiado'); }
    catch { message('Selecione e copie o comando acima'); }
  });
  request().then(render).catch(error => message(error.message, 'warn'));
})();
