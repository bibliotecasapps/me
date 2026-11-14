// Página de entrada: login/cadastro/reset com e-mail e senha.
(() => {
  const panel = document.querySelector('#auth');
  const tabLogin = document.querySelector('#tab-login');
  const tabRegister = document.querySelector('#tab-register');

  const loginForm = document.querySelector('#login-form');
  const loginEmail = document.querySelector('#login-email');
  const loginPassword = document.querySelector('#login-password');
  const loginMsg = document.querySelector('#login-msg');

  const registerForm = document.querySelector('#register-form');
  const registerName = document.querySelector('#register-name');
  const registerEmail = document.querySelector('#register-email');
  const registerPassword = document.querySelector('#register-password');
  const registerConfirm = document.querySelector('#register-confirm');
  const registerMsg = document.querySelector('#register-msg');

  const resetReqForm = document.querySelector('#reset-request-form');
  const resetEmail = document.querySelector('#reset-email');
  const resetReqMsg = document.querySelector('#reset-request-msg');

  const resetConfForm = document.querySelector('#reset-confirm-form');
  const resetPassword = document.querySelector('#reset-password');
  const resetConfirm = document.querySelector('#reset-confirm');
  const resetConfMsg = document.querySelector('#reset-confirm-msg');

  const openReset = document.querySelector('#open-reset');
  const backToLogin = document.querySelector('#back-to-login');

  let activeResetToken = '';

  const emailValid = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  const setMsg = (el, text, tone = '') => { el.textContent = text || ''; el.dataset.tone = tone; };

  function show(view) {
    const forms = { login: loginForm, register: registerForm, reset: resetReqForm, 'reset-confirm': resetConfForm };
    for (const k of Object.keys(forms)) forms[k].hidden = k !== view;
    const tabsVisible = view === 'login' || view === 'register';
    tabLogin.hidden = !tabsVisible;
    tabRegister.hidden = !tabsVisible;
    tabLogin.setAttribute('aria-selected', String(view === 'login'));
    tabRegister.setAttribute('aria-selected', String(view === 'register'));
    requestAnimationFrame(() => {
      const focusMap = {
        login: loginEmail.value ? loginPassword : loginEmail,
        register: registerEmail.value ? registerPassword : registerEmail,
        reset: resetEmail,
        'reset-confirm': resetPassword
      };
      focusMap[view]?.focus({ preventScroll: true });
      panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  async function post(url, body) {
    const resp = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await resp.json().catch(() => ({}));
    return { resp, data };
  }

  tabLogin.addEventListener('click', () => {
    if (!loginEmail.value) loginEmail.value = registerEmail.value;
    show('login');
  });
  loginForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const email = loginEmail.value.trim().toLowerCase();
    const password = loginPassword.value;
    if (!emailValid(email)) { setMsg(loginMsg, 'Informe um e-mail válido.', 'warn'); loginEmail.focus(); return; }
    if (!password) { setMsg(loginMsg, 'Informe sua senha.', 'warn'); loginPassword.focus(); return; }
    const btn = loginForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    setMsg(loginMsg, 'Entrando…', '');
    try {
      const { resp, data } = await post('/api/auth/login', { email, password });
      if (resp.ok && data.ok) {
        setMsg(loginMsg, 'Tudo certo. Abrindo área de membros…', 'ok');
        location.href = data.redirect || '/members';
        return;
      }
      setMsg(loginMsg, data.message || 'Não foi possível entrar agora. Tente novamente.', 'warn');
    } catch {
      setMsg(loginMsg, 'Falha de rede. Confira sua conexão.', 'warn');
    } finally {
      btn.disabled = false;
    }
  });

  tabRegister.addEventListener('click', () => {
    if (!registerEmail.value) registerEmail.value = loginEmail.value;
    show('register');
  });
  registerForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const email = registerEmail.value.trim().toLowerCase();
    const password = registerPassword.value;
    const name = registerName.value.trim();
    if (name.length < 2) { setMsg(registerMsg, 'Informe seu nome.', 'warn'); registerName.focus(); return; }
    if (!emailValid(email)) { setMsg(registerMsg, 'Informe um e-mail válido.', 'warn'); registerEmail.focus(); return; }
    if (password.length < 8) { setMsg(registerMsg, 'A senha precisa ter pelo menos 8 caracteres.', 'warn'); registerPassword.focus(); return; }
    if (password !== registerConfirm.value) { setMsg(registerMsg, 'As senhas não conferem.', 'warn'); registerConfirm.focus(); return; }
    const btn = registerForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    setMsg(registerMsg, 'Criando conta…', '');
    try {
      const { resp, data } = await post('/api/auth/register', { name, email, password });
      if (resp.ok && data.ok && data.authorized) {
        setMsg(registerMsg, 'Conta criada. Abrindo área de membros…', 'ok');
        location.href = data.redirect || '/members';
        return;
      }
      if (resp.ok && data.ok) {
        setMsg(registerMsg, data.message || 'Conta criada!', 'ok');
        registerPassword.value = '';
        registerConfirm.value = '';
        return;
      }
      if (resp.status === 409) {
        loginEmail.value = email;
        show('login');
        setMsg(loginMsg, data.message || 'Já existe uma conta com este e-mail. Entre com sua senha.', 'warn');
        return;
      }
      setMsg(registerMsg, data.message || 'Não foi possível criar a conta agora. Tente novamente.', 'warn');
    } catch {
      setMsg(registerMsg, 'Falha de rede. Confira sua conexão.', 'warn');
    } finally {
      btn.disabled = false;
    }
  });

  openReset.addEventListener('click', () => {
    if (!resetEmail.value) resetEmail.value = loginEmail.value;
    show('reset');
  });
  backToLogin.addEventListener('click', () => show('login'));
  resetReqForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const email = resetEmail.value.trim().toLowerCase();
    if (!emailValid(email)) { setMsg(resetReqMsg, 'Informe um e-mail válido.', 'warn'); resetEmail.focus(); return; }
    const btn = resetReqForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    setMsg(resetReqMsg, 'Enviando link…', '');
    try {
      const { resp, data } = await post('/api/auth/password-reset-request', { email });
      if (resp.ok && data.ok) setMsg(resetReqMsg, data.message || 'Se este e-mail tiver conta, o link chega em instantes.', 'ok');
      else setMsg(resetReqMsg, data.message || 'Não foi possível enviar agora.', 'warn');
    } catch {
      setMsg(resetReqMsg, 'Falha de rede. Confira sua conexão.', 'warn');
    } finally {
      btn.disabled = false;
    }
  });

  resetConfForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const password = resetPassword.value;
    if (password.length < 8) { setMsg(resetConfMsg, 'A senha precisa ter pelo menos 8 caracteres.', 'warn'); resetPassword.focus(); return; }
    if (password !== resetConfirm.value) { setMsg(resetConfMsg, 'As senhas não conferem.', 'warn'); resetConfirm.focus(); return; }
    const btn = resetConfForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    setMsg(resetConfMsg, 'Salvando…', '');
    try {
      const { resp, data } = await post('/api/auth/password-reset-confirm', { token: activeResetToken, password });
      if (resp.ok && data.ok && data.authorized) {
        setMsg(resetConfMsg, 'Senha atualizada. Abrindo área de membros…', 'ok');
        location.href = data.redirect || '/members';
        return;
      }
      if (resp.ok && data.ok) {
        setMsg(resetConfMsg, data.message || 'Senha atualizada.', 'ok');
        setTimeout(() => show('login'), 1200);
        return;
      }
      setMsg(resetConfMsg, data.message || 'Link expirado ou inválido. Peça um novo.', 'warn');
    } catch {
      setMsg(resetConfMsg, 'Falha de rede. Confira sua conexão.', 'warn');
    } finally {
      btn.disabled = false;
    }
  });

  const params = new URLSearchParams(location.search);
  const banners = {
    session: 'Sua sessão expirou. Entre novamente.',
    not_authorized: 'Este e-mail ainda não tem acesso liberado.',
    error: 'Algo deu errado. Tente novamente.'
  };
  const presetEmail = (params.get('email') || '').trim().toLowerCase();
  if (emailValid(presetEmail)) {
    loginEmail.value = presetEmail;
    registerEmail.value = presetEmail;
    resetEmail.value = presetEmail;
  }
  const resetToken = params.get('reset');
  const e = params.get('e');
  const criar = params.has('criar');

  fetch('/api/me', { credentials: 'same-origin' })
    .then(r => r.json())
    .catch(() => ({}))
    .then((me) => {
      if (me?.authenticated && me?.authorized && !resetToken) {
        location.replace('/members');
        return;
      }
      if (resetToken && resetToken.length >= 20) {
        activeResetToken = resetToken;
        show('reset-confirm');
      } else if (criar) {
        show('register');
      } else if (e && banners[e]) {
        show('login');
        setMsg(loginMsg, banners[e], 'warn');
      } else {
        show('login');
      }
      if (params.toString()) history.replaceState(null, '', location.pathname);
    });
})();
