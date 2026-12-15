import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './shared/api_client.js';
import { Workspace } from './shared/workspace.js';
import { Notice } from './shared/ui_helpers.js';
import { Header, useNavigation } from './shared/navigation.js';
import { Authentication } from './authentication/sign_in.js';
import { Settings } from './settings/account_settings.js';
import { Overview } from './overview/spending_overview.js';
import { Receipts } from './receipts/receipt_form.js';

function Dashboard({ user, setUser, route, dialog, setDialog, notify }) {
  const [revision, setRevision] = useState(0);
  const [session] = useState(() => new AbortController());
  const { signal } = session;
  useLayoutEffect(() => () => session.abort(), [session]);

  const onError = useCallback((error, localError) => {
    if (signal.aborted) return;
    if (error.status === 401) setUser(null);
    else if (localError) return localError(error.message);
    notify(error.message, true);
  }, [signal, setUser, notify]);

  function logout() {
    if (signal.aborted) return;
    history.replaceState(null, '', location.pathname + location.search);
    setUser(null);
    notify('You signed out.');
  }

  const context = {
    revision, refresh: () => setRevision(value => value + 1), signal, onError,
    notify: (...args) => { if (!signal.aborted) notify(...args); },
    dialog, setDialog, close: () => setDialog(null),
  };
  return <Workspace.Provider value={context}>
    <div id="workspace">
      {dialog === 'settings' && <Settings user={user} setUser={setUser} logout={logout} />}
      <Overview hidden={route !== 'overview'} />
      <Receipts hidden={route !== 'receipts'} />
    </div>
  </Workspace.Provider>;
}

function App() {
  const [user, setUser] = useState(undefined);
  const [notice, setNotice] = useState({});
  const notify = useCallback((message, error = false) => setNotice({ message, error }), []);
  const main = useRef(null);
  const navigation = useNavigation(user, main, notify);
  useEffect(() => {
    api('/auth/me').then(result => setUser(result.user)).catch(error => {
      setUser(null);
      if (error.status !== 401) notify(error.message, true);
    });
  }, [notify]);

  return <>
    <a className="skip-link" href="#main" onClick={event => {
      event.preventDefault();
      main.current.focus();
    }}>Skip to content</a>
    <Header {...navigation} user={user} />
    <main id="main" className="wrap" tabIndex="-1" ref={main}>
      <Notice id="status" {...notice} />
      {user === null && <Authentication signUp={navigation.signUp} notify={notify} setUser={setUser} />}
      {user && <Dashboard user={user} setUser={setUser} {...navigation} notify={notify} />}
    </main>
    <footer className="site-footer">
      <div className="wrap contact-footer">
        <h2>Contact us</h2>
        <a href="mailto:snapsend.verify@gmail.com">snapsend.verify@gmail.com</a>
      </div>
    </footer>
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
