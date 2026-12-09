let turnstileScript;

function loadTurnstile() {
  turnstileScript ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.addEventListener('load', () => {
      if (window.turnstile?.render) resolve(window.turnstile);
      else reject(new Error('Human verification could not load.'));
    }, { once: true });
    script.addEventListener('error', () => {
      script.remove();
      reject(new Error('Human verification could not load.'));
    }, { once: true });
    document.head.append(script);
  }).catch(error => {
    turnstileScript = undefined;
    throw error;
  });
  return turnstileScript;
}

export function createBotVerification() {
  const root = document.documentElement;
  const sitekey = root.dataset.turnstileSiteKey;
  if (!sitekey) return { show() {}, takeToken() {}, reset() {} };

  const panel = document.querySelector('#auth-verification');
  const container = document.querySelector('#turnstile-widget');
  const status = document.querySelector('#turnstile-status');
  const retry = document.querySelector('#turnstile-retry');
  document.querySelector('#turnstile-test-note').hidden = !root.hasAttribute('data-turnstile-test');
  let currentAction;
  let widgetId;
  let token;
  let renderVersion = 0;

  function showStatus(message = '', canRetry = false) {
    status.textContent = message;
    status.hidden = !message;
    retry.hidden = !canRetry;
    retry.parentElement.hidden = !canRetry;
  }

  async function renderWidget() {
    const version = ++renderVersion;
    showStatus('Loading human verification…');
    try {
      const turnstile = await loadTurnstile();
      if (version !== renderVersion) return;
      showStatus();
      widgetId = turnstile.render(container, {
        sitekey,
        action: currentAction,
        theme: root.dataset.theme || 'auto',
        size: container.clientWidth >= 300 ? 'flexible' : 'compact',
        'response-field': false,
        callback(value) {
          if (version !== renderVersion) return;
          token = value;
          showStatus();
        },
        'expired-callback'() {
          if (version !== renderVersion) return;
          token = undefined;
          showStatus('Verification expired. Try again.', true);
        },
        'error-callback'() {
          if (version !== renderVersion) return true;
          token = undefined;
          showStatus('Human verification could not finish. Try again.', true);
          return true;
        },
      });
    } catch {
      if (version === renderVersion) showStatus('Human verification could not load. Try again.', true);
    }
  }

  function show(action, form) {
    if (action === currentAction) return;
    currentAction = action;
    renderVersion++;
    token = undefined;
    if (widgetId !== undefined) window.turnstile.remove(widgetId);
    widgetId = undefined;
    panel.hidden = !form;
    if (!form) return;
    form.querySelector('button[type="submit"]').before(panel);
    void renderWidget();
  }

  function reset(action) {
    if (!currentAction || action !== currentAction) return;
    token = undefined;
    if (widgetId !== undefined) {
      showStatus();
      window.turnstile.reset(widgetId);
    } else void renderWidget();
  }

  retry.addEventListener('click', () => reset(currentAction));
  return {
    show,
    reset,
    takeToken(action) {
      if (!token || action !== currentAction) throw new Error('Complete the human verification and try again.');
      const value = token;
      token = undefined;
      return value;
    },
  };
}
