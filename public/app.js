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
      enterWorkspace(user);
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
    clearWorkspace();
    history.replaceState(null, '', location.pathname + location.search);
    document.querySelector('#account-title').focus();
    showStatus('You signed out.');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    logout.disabled = false;
  }
});

const categoryForm = document.querySelector('#category-form');
const categoryTitle = document.querySelector('#category-form-title');
const categoryList = document.querySelector('#category-list');
const categorySave = document.querySelector('#category-save');
const categoryCancel = document.querySelector('#category-cancel');
let workspaceVersion = 0;
let categoryId = null;

function resetCategoryForm() {
  categoryId = null;
  categoryForm.reset();
  categoryTitle.textContent = 'Add a category';
  categorySave.textContent = 'Add category';
  categoryCancel.hidden = true;
}

function editCategory(category) {
  if (categorySave.disabled) return;
  categoryId = category.id;
  categoryForm.elements.name.value = category.name;
  categoryForm.elements.color.value = category.color;
  categoryTitle.textContent = 'Edit category';
  categorySave.textContent = 'Save changes';
  categoryCancel.hidden = false;
  categoryForm.elements.name.focus();
}

async function refreshCategories(version) {
  const { categories } = await api('/categories');
  if (version !== workspaceVersion) return;
  categoryList.replaceChildren(...categories.map(category => {
    const row = element('li', null, 'row');
    const name = element('span', category.name, 'category-name');
    const swatch = element('span', null, 'swatch');
    swatch.style.backgroundColor = category.color;
    swatch.setAttribute('aria-hidden', 'true');
    name.prepend(swatch);
    const edit = element('button', 'Edit', 'secondary');
    edit.setAttribute('aria-label', 'Edit ' + category.name);
    edit.addEventListener('click', () => editCategory(category));
    row.append(name, edit);
    return row;
  }));
}

function clearWorkspace() {
  workspaceVersion++;
  resetCategoryForm();
  categorySave.disabled = false;
  categoryCancel.disabled = false;
  categoryList.replaceChildren();
  renderAccount(null);
}

function handleCategoryError(error, version) {
  if (version !== workspaceVersion) return;
  if (error.status === 401) clearWorkspace();
  showStatus(error.message, true);
}

function enterWorkspace(user) {
  const version = ++workspaceVersion;
  renderAccount(user);
  categorySave.disabled = true;
  refreshCategories(version)
    .catch(error => handleCategoryError(error, version))
    .finally(() => {
      if (version === workspaceVersion) categorySave.disabled = false;
    });
}

categoryCancel.addEventListener('click', resetCategoryForm);
categoryForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (categorySave.disabled) return;
  categorySave.disabled = true;
  categoryCancel.disabled = true;
  const version = workspaceVersion;
  const id = categoryId;
  const data = Object.fromEntries(new FormData(categoryForm));
  showStatus();
  try {
    await api(id ? '/categories/' + id : '/categories', { method: id ? 'PUT' : 'POST', data });
    if (version !== workspaceVersion) return;
    resetCategoryForm();
    await refreshCategories(version);
    if (version === workspaceVersion) showStatus(id ? 'Category updated.' : 'Category added.');
  } catch (error) {
    handleCategoryError(error, version);
  } finally {
    if (version === workspaceVersion) {
      categorySave.disabled = false;
      categoryCancel.disabled = false;
    }
  }
});

try {
  const { user } = await api('/auth/me');
  enterWorkspace(user);
} catch (error) {
  renderAccount(null);
  if (error.status !== 401) showStatus(error.message, true);
}
