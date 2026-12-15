import { useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './ui_helpers.js';

export function useNavigation(user, main, notify) {
  const [hash, setHash] = useState(location.hash);
  const [dialog, setDialog] = useState(null);
  const signedIn = user === undefined ? undefined : Boolean(user);
  const ready = useRef(false);
  const route = ['#receipts', '#categories'].includes(hash) ? 'receipts' : 'overview';

  function focusPage() {
    window.scrollTo(0, 0);
    main.current.querySelector('[data-screen]:not([hidden]) h1, #account-title')?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    function navigate() {
      setDialog(null);
      notify();
      setHash(location.hash);
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, [notify]);

  useLayoutEffect(() => {
    if (signedIn === undefined) return;
    if (!signedIn) setDialog(null);
    document.body.classList.toggle('auth-page', !signedIn);
    if (signedIn && ['#sign-in', '#sign-up', '#categories'].includes(location.hash)) {
      if (location.hash === '#categories') setDialog('categories');
      history.replaceState(null, '', '#' + route);
    }
    setHash(location.hash);
    if (ready.current && location.hash === hash) focusPage();
    ready.current = true;
  }, [signedIn, hash, route]);

  function repeatLink(event) {
    if (event.currentTarget.hash !== location.hash || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setDialog(null);
    focusPage();
  }

  return { route, dialog, setDialog, repeatLink, signUp: hash === '#sign-up' };
}

export function Header({ user, signUp, route, repeatLink, setDialog }) {
  return <header className="top">
    <div className="wrap bar">
      <a className="brand" href="/" aria-label="SnapSpend home">
        <img src="/assets/icons/snapspend.svg" width="51" height="38" alt="" />
        <span>SnapSpend</span>
      </a>
      {user === null && <div id="auth-navigation" className="auth-navigation">
        <span id="auth-prompt" className="muted">{signUp ? 'Already have an account?' : 'New to SnapSpend?'}</span>
        <a id="auth-toggle" className="auth-toggle" href={signUp ? '#sign-in' : '#sign-up'}>{signUp ? 'Sign in' : 'Sign up'}</a>
      </div>}
      {user && <>
        <nav id="navigation" aria-label="Main navigation">
          {['overview', 'receipts'].map(page => <a key={page} href={'#' + page} onClick={repeatLink}
            aria-current={route === page ? 'page' : undefined}>{page === 'overview' ? 'Overview' : 'Receipts'}</a>)}
        </nav>
        <button id="settings-open" className="icon-button" aria-label="Settings" title="Settings"
          aria-haspopup="dialog" onClick={() => setDialog('settings')}><Icon name="settings" /></button>
      </>}
    </div>
  </header>;
}
