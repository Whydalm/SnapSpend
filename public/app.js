export function showStatus(message = '', error = false) {
  const status = document.querySelector('#status');
  status.textContent = message;
  status.hidden = !message;
  status.classList.toggle('error', error);
}

export function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  if (className) node.className = className;
  return node;
}

async function api(path, { method = 'GET', data } = {}) {
  const options = { method };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const response = await fetch('/api' + path, options);
  const value = await response.json();
  if (!response.ok) {
    const error = new Error(value.error || 'The request failed.');
    error.status = response.status;
    throw error;
  }
  return value;
}

function renderAccount(user) {
  document.querySelector('#account').hidden = Boolean(user);
  for (const id of ['workspace', 'navigation', 'logout']) {
    document.getElementById(id).hidden = !user;
  }
}

const accountForms = new Map([
  ['login', document.querySelector('#login-form')],
  ['register', document.querySelector('#register-form')],
]);
const accountButtons = Array.from(accountForms.values(), form => form.querySelector('button'));
let signingIn = false;

for (const [action, form] of accountForms) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (signingIn) return;
    signingIn = true;
    for (const button of accountButtons) button.disabled = true;
    showStatus();
    try {
      const data = Object.fromEntries(new FormData(form));
      const { user } = await api('/auth/' + action, { method: 'POST', data });
      for (const accountForm of accountForms.values()) accountForm.reset();
      renderAccount(user);
      document.querySelector('#overview-title').focus();
    } catch (error) {
      showStatus(error.message, true);
    } finally {
      signingIn = false;
      for (const button of accountButtons) button.disabled = false;
    }
  });
}

const logout = document.querySelector('#logout');
logout.addEventListener('click', async () => {
  logout.disabled = true;
  try {
    await api('/auth/logout', { method: 'POST' });
    renderAccount(null);
    history.replaceState(null, '', location.pathname + location.search);
    document.querySelector('#account-title').focus();
    showStatus('You signed out.');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    logout.disabled = false;
  }
});

try {
  const { user } = await api('/auth/me');
  renderAccount(user);
} catch (error) {
  renderAccount(null);
  if (error.status !== 401) showStatus(error.message, true);
}
