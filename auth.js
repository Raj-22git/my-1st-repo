(() => {
  const config = window.ROAM_SUPABASE || {};
  const gate = document.getElementById('authGate');
  const app = document.getElementById('appShell');
  const setupNotice = document.getElementById('authSetupNotice');
  const storageKey = 'roam-auth-session-v1';
  let recoveryToken = '';

  const screens = {
    signIn: document.getElementById('signInForm'),
    signUp: document.getElementById('signUpForm'),
    forgot: document.getElementById('forgotForm'),
    reset: document.getElementById('resetForm')
  };
  const configured = /^https:\/\//i.test(config.url || '') && Boolean(config.anonKey);

  function showScreen(name) {
    Object.entries(screens).forEach(([key, form]) => { form.hidden = key !== name; });
    Object.values(screens).forEach(form => form.querySelectorAll('.auth-message').forEach(node => { node.textContent = ''; node.className = 'auth-message'; }));
    const verificationNotice = document.getElementById('verificationNotice');
    if (verificationNotice) verificationNotice.hidden = true;
    if (!configured) setupNotice.hidden = false;
  }
  function showVerificationNotice(email) {
    showScreen('signIn');
    document.getElementById('signInEmail').value = email;
    document.getElementById('verificationEmail').textContent = email;
    document.getElementById('verificationResendMessage').textContent = '';
    document.getElementById('verificationNotice').hidden = false;
  }
  function showApp(authenticated) {
    gate.hidden = true;
    app.hidden = false;
    document.getElementById('signOutButton').hidden = !authenticated;
    window.dispatchEvent(new Event('roam:app-open'));
  }
  function message(id, text, kind = 'error') {
    const node = document.getElementById(id);
    node.textContent = text;
    node.className = `auth-message ${kind}`;
  }
  function readSession() {
    try { return JSON.parse(localStorage.getItem(storageKey) || sessionStorage.getItem(storageKey) || 'null'); }
    catch { return null; }
  }
  function writeSession(session) {
    if (session?.access_token) {
      const remember = document.getElementById('rememberMe')?.checked ?? true;
      localStorage.removeItem(storageKey);
      sessionStorage.removeItem(storageKey);
      (remember ? localStorage : sessionStorage).setItem(storageKey, JSON.stringify(session));
    }
  }
  async function api(path, { method = 'POST', body, token } = {}) {
    if (!configured) throw new Error('Connect Supabase first. See the setup note below this form.');
    const response = await fetch(`${config.url.replace(/\/$/, '')}/auth/v1/${path}`, {
      method,
      headers: {
        apikey: config.anonKey,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const raw = data.msg || data.message || data.error_description || data.error || 'That request could not be completed.';
      throw new Error(String(raw));
    }
    return data;
  }
  function humanError(error) {
    const text = String(error?.message || 'Something went wrong. Please try again.');
    if (/invalid login credentials/i.test(text)) return 'That email and password don’t match. Try again or reset your password.';
    if (/user already registered/i.test(text)) return 'An account already uses this email. Try signing in instead.';
    if (/password should be at least/i.test(text)) return 'Choose a password with at least 8 characters.';
    if (/email not confirmed/i.test(text)) return 'Confirm your email from the message in your inbox, then sign in.';
    if (/rate limit/i.test(text)) return 'Too many attempts just now. Please wait a little and try again.';
    return text;
  }
  async function validateUser(token) {
    return api('user', { method: 'GET', token });
  }
  async function refreshSession(session) {
    if (!session?.refresh_token) return null;
    return api('token?grant_type=refresh_token', { body: { refresh_token: session.refresh_token } });
  }
  window.roamUpdateAuthProfile = async ({ name, email, phone }) => {
    const session = readSession();
    if (!session?.access_token) throw new Error('Sign in to update your account email.');
    const updated = await api('user', { method: 'PUT', token: session.access_token, body: { email, data: { full_name: name, phone } } });
    if (session.user) session.user = { ...session.user, email: updated.email || session.user.email, user_metadata: { ...(session.user.user_metadata || {}), full_name: name, phone } };
    localStorage.setItem(storageKey, JSON.stringify(session));
    return updated;
  };

  window.roamDeleteAuthAccount = async () => {
    const session = readSession();
    if (!session?.access_token) throw new Error('Sign in again before deleting your account.');
    const response = await fetch(`${config.url.replace(/\/$/, '')}/functions/v1/delete-account`, {
      method: 'POST',
      headers: { apikey: config.anonKey, Authorization: `Bearer ${session.access_token}` }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Could not delete your account.');
    const accountKeys = session.user?.id ? [`roam-groups-v1:${session.user.id}`, `roam-active-group:${session.user.id}`] : [];
    for (const key of [storageKey, 'roam-groups-v1', 'roam-active-group', 'roam-trip-ledger-v1', ...accountKeys]) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }
    return result;
  };

  document.querySelectorAll('[data-show-auth]').forEach(button => button.addEventListener('click', () => showScreen(button.dataset.showAuth)));
  document.querySelectorAll('[data-toggle-password]').forEach(button => button.addEventListener('click', () => {
    const input = document.getElementById(button.dataset.togglePassword);
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    button.textContent = isHidden ? 'Hide' : 'Show';
    button.setAttribute('aria-label', `${isHidden ? 'Hide' : 'Show'} password`);
    button.setAttribute('aria-pressed', String(isHidden));
  }));
  document.getElementById('previewApp').addEventListener('click', () => showApp(false));

  document.getElementById('signInForm').addEventListener('submit', async event => {
    event.preventDefault();
    const email = document.getElementById('signInEmail').value.trim();
    const password = document.getElementById('signInPassword').value;
    try {
      const data = await api('token?grant_type=password', { body: { email, password } });
      writeSession(data);
      showApp(true);
    } catch (error) {
      if (/email not confirmed/i.test(String(error?.message || ''))) showVerificationNotice(email);
      message('signInMessage', humanError(error));
    }
  });

  document.getElementById('signUpForm').addEventListener('submit', async event => {
    event.preventDefault();
    const name = document.getElementById('signUpName').value.trim();
    const email = document.getElementById('signUpEmail').value.trim();
    const password = document.getElementById('signUpPassword').value;
    if (password.length < 8) return message('signUpMessage', 'Choose a password with at least 8 characters.');
    try {
      const data = await api('signup', { body: { email, password, data: { full_name: name } } });
      if (data.access_token) {
        writeSession(data);
        showApp(true);
      } else {
        showVerificationNotice(email);
      }
    } catch (error) { message('signUpMessage', humanError(error)); }
  });

  document.getElementById('resendConfirmation').addEventListener('click', async event => {
    const button = event.currentTarget, email = document.getElementById('signInEmail').value.trim(), status = document.getElementById('verificationResendMessage');
    if (!email) { status.textContent = 'Enter your email address first.'; return; }
    button.disabled = true;
    status.textContent = 'Sending…';
    try {
      await api('resend', { body: { type: 'signup', email } });
      status.textContent = 'Confirmation email sent. Check your inbox and spam/junk folder.';
    } catch (error) {
      status.textContent = humanError(error);
    } finally { button.disabled = false; }
  });

  document.getElementById('forgotForm').addEventListener('submit', async event => {
    event.preventDefault();
    const email = document.getElementById('forgotEmail').value.trim();
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    try {
      await api(`recover?redirect_to=${encodeURIComponent(redirectTo)}`, { body: { email } });
      message('forgotMessage', 'If an account matches that email, a reset link is on its way. Check your inbox and spam folder.', 'success');
    } catch (error) { message('forgotMessage', humanError(error)); }
  });

  document.getElementById('resetForm').addEventListener('submit', async event => {
    event.preventDefault();
    const password = document.getElementById('resetPassword').value;
    const confirmation = document.getElementById('resetPasswordConfirm').value;
    if (password.length < 8) return message('resetMessage', 'Choose a password with at least 8 characters.');
    if (password !== confirmation) return message('resetMessage', 'Those passwords don’t match yet.');
    if (!recoveryToken) return message('resetMessage', 'This reset link is missing or expired. Request a new one.');
    try {
      await api('user', { method: 'PUT', token: recoveryToken, body: { password } });
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      recoveryToken = '';
      showScreen('signIn');
      message('signInMessage', 'Password updated. Sign in with your new password.', 'success');
    } catch (error) { message('resetMessage', humanError(error)); }
  });

  document.getElementById('signOutButton').addEventListener('click', async () => {
    const session = readSession();
    if (session?.access_token && configured) {
      try { await api('logout', { token: session.access_token }); } catch { /* Local sign-out still works if the network is unavailable. */ }
    }
    localStorage.removeItem(storageKey);
    sessionStorage.removeItem(storageKey);
    app.hidden = true;
    gate.hidden = false;
    showScreen('signIn');
  });

  async function boot() {
    if (!configured) {
      setupNotice.hidden = false;
      showScreen('signIn');
      return;
    }
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const accessToken = hash.get('access_token');
    const type = hash.get('type');
    if (accessToken && type === 'recovery') {
      recoveryToken = accessToken;
      showScreen('reset');
      return;
    }
    if (accessToken && ['signup', 'magiclink', 'invite'].includes(type)) {
      try {
        await validateUser(accessToken);
        const session = { access_token: accessToken, refresh_token: hash.get('refresh_token') || '', expires_at: Number(hash.get('expires_at')) || 0 };
        writeSession(session);
        history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
        showApp(true);
        return;
      } catch { /* The normal sign-in screen below explains the next step. */ }
    }
    const session = readSession();
    if (session?.access_token) {
      try {
        let activeSession = session;
        if (session.expires_at && session.expires_at * 1000 < Date.now() + 30000) {
          activeSession = await refreshSession(session);
          if (!activeSession?.access_token) throw new Error('Session expired.');
          writeSession(activeSession);
        }
        await validateUser(activeSession.access_token);
        showApp(true);
        return;
      } catch { localStorage.removeItem(storageKey); }
    }
    gate.hidden = false;
    app.hidden = true;
    showScreen('signIn');
  }

  setupNotice.innerHTML = '<strong>Connect your Supabase project to turn on accounts.</strong><span>Create a free project, then paste its Project URL and publishable key into <code>auth-config.js</code>. A legacy anon/public key also works. Never use a secret or service_role key in this browser app.</span><a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Open Supabase Dashboard ↗</a>';
  if (!configured) setupNotice.hidden = false;
  boot();
})();
