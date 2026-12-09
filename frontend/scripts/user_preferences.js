(() => {
  const storageKey = 'snapspend.preferences';
  const options = {
    theme: ['dark', 'light', 'system'],
    font: ['system', 'inter', 'geist', 'manrope'],
    textSize: ['standard', 'large'],
    startPage: ['overview', 'receipts'],
  };
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  let stored;
  try {
    stored = JSON.parse(localStorage.getItem(storageKey));
  } catch {
    stored = null;
  }
  const preferences = Object.fromEntries(
    Object.entries(options).map(([key, allowed]) => [
      key, allowed.includes(stored?.[key]) ? stored[key] : allowed[0],
    ]),
  );

  function applyPreferences() {
    const theme = preferences.theme === 'system'
      ? (systemTheme.matches ? 'dark' : 'light') : preferences.theme;
    const themeChanged = root.dataset.theme !== theme;
    Object.assign(root.dataset, preferences, { theme });
    if (themeChanged) document.dispatchEvent(new Event('snapspend:themechange'));
  }

  applyPreferences();
  systemTheme.addEventListener('change', applyPreferences);

  document.addEventListener('DOMContentLoaded', () => {
    const settings = document.querySelector('#appearance-settings');
    const toggle = settings.querySelector('summary');
    for (const control of settings.querySelectorAll('[data-preference]')) {
      const key = control.dataset.preference;
      control.value = preferences[key];
      control.addEventListener('change', () => {
        if (!options[key].includes(control.value)) return;
        preferences[key] = control.value;
        applyPreferences();
        try {
          localStorage.setItem(storageKey, JSON.stringify(preferences));
        } catch {
          const label = control.closest('label');
          label.title = 'This browser could not save the setting after reload.';
        }
      });
    }
    settings.addEventListener('keydown', event => {
      if (!settings.open || event.key !== 'Escape') return;
      event.preventDefault();
      settings.open = false;
      toggle.focus();
    });
    document.addEventListener('pointerdown', event => {
      if (!settings.contains(event.target)) settings.open = false;
    });
  });
})();
