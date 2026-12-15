const storageKey = 'snapspend.preferences';
const options = {
  theme: ['dark', 'light', 'system'],
  textSize: ['standard', 'large'],
};
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const root = document.documentElement;
let stored;
try {
  stored = JSON.parse(localStorage.getItem(storageKey));
} catch {
  stored = null;
}
export const preferences = Object.fromEntries(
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

export function changePreference(key, value) {
  if (!options[key].includes(value)) return;
  preferences[key] = value;
  applyPreferences();
  localStorage.setItem(storageKey, JSON.stringify(preferences));
}
