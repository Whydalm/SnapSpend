import { useEffect, useRef, useState } from 'react';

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

export function Verification({ action, token }) {
  const container = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const root = document.documentElement;

  useEffect(() => {
    let active = true;
    let widget;
    setError('');
    setLoading(true);
    function fail(message) {
      if (!active) return;
      token.current = null;
      setError(message);
      setLoading(false);
    }
    loadTurnstile().then(turnstile => {
      if (!active) return;
      setLoading(false);
      widget = turnstile.render(container.current, {
        sitekey: root.dataset.turnstileSiteKey, action,
        theme: root.dataset.theme || 'auto',
        size: container.current.clientWidth >= 300 ? 'flexible' : 'compact',
        'response-field': false,
        callback(value) {
          if (active) {
            token.current = value;
            setError('');
          }
        },
        'expired-callback': () => fail('Verification expired. Try again.'),
        'error-callback': () => {
          fail('Human verification could not finish. Try again.');
          return true;
        },
      });
    }).catch(() => fail('Human verification could not load. Try again.'));
    return () => {
      active = false;
      token.current = null;
      if (widget !== undefined) window.turnstile.remove(widget);
    };
  }, [action, attempt, token]);

  return <div id="auth-verification" className="auth-verification fields">
    <div id="turnstile-widget" ref={container} />
    {root.hasAttribute('data-turnstile-test') && <p id="turnstile-test-note" className="muted">Turnstile test mode</p>}
    {(loading || error) && <p id="turnstile-status" className="muted" role="status">{error || 'Loading human verification…'}</p>}
    {error && <div><button id="turnstile-retry" className="secondary" type="button"
      onClick={() => setAttempt(value => value + 1)}>Retry verification</button></div>}
  </div>;
}
