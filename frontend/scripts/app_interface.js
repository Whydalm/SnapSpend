import { createBotVerification } from '/bot_verification.js';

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

async function api(path, { method = 'GET', data, file } = {}) {
  const options = { method };
  if (file) {
    options.headers = { 'Content-Type': file.type };
    options.body = file;
  } else if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const response = await fetch('/api' + path, options);
  if (response.ok && response.headers.get('Content-Type')?.startsWith('text/csv')) return response.blob();
  const value = await response.json();
  if (!response.ok) {
    const error = new Error(value.error || 'The request failed.');
    error.status = response.status;
    throw error;
  }
  return value;
}

const workspaceLinks = [...document.querySelectorAll('#navigation a')];
const workspaceScreens = new Map([...document.querySelectorAll('#workspace [data-screen]')]
  .map(screen => ['#' + screen.dataset.screen, screen]));
const appearanceSettings = document.querySelector('#appearance-settings');
const settingsAccountName = document.querySelector('#settings-account-name');
const settingsAccountEmail = document.querySelector('#settings-account-email');
const settingsAccountStatus = document.querySelector('#settings-account-status');
const settingsAccountForms = [...appearanceSettings.querySelectorAll('[data-account-change]')];
const settingsAccountButtons = settingsAccountForms.map(form => form.querySelector('button'));
let signedIn = false;
let accountUpdateVersion = null;

function startPageHash() {
  return document.documentElement.dataset.startPage === 'receipts' ? '#receipts' : '#overview';
}

function renderWorkspaceScreen(focus = false) {
  const showCategories = location.hash === '#categories';
  const route = showCategories ? '#receipts' : (workspaceScreens.has(location.hash) ? location.hash : startPageHash());
  if (route !== '#overview') closeMonthPicker();
  for (const [hash, screen] of workspaceScreens) screen.hidden = hash !== route;
  for (const link of workspaceLinks) {
    if (link.hash === route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (categoryDialog.open) categoryDialog.close();
  if (appearanceSettings.open) appearanceSettings.close();
  window.scrollTo(0, 0);
  if (focus) workspaceScreens.get(route).querySelector('h1').focus({ preventScroll: true });
  if (!showCategories) return;
  history.replaceState(null, '', '#receipts');
  openCategoryDialog();
}

function renderAccount(user, focus = false) {
  signedIn = Boolean(user);
  displayAccountDetails(user);
  for (const button of settingsAccountButtons) button.disabled = false;
  document.body.classList.toggle('auth-page', !signedIn);
  document.querySelector('#auth-navigation').hidden = signedIn;
  document.querySelector('#account').hidden = Boolean(user);
  if (!signedIn && appearanceSettings.open) appearanceSettings.close();
  for (const id of ['workspace', 'navigation', 'logout', 'settings-open']) {
    document.getElementById(id).hidden = !user;
  }
  if (signedIn) {
    botVerification.show();
    if (location.hash === '#sign-in' || location.hash === '#sign-up') {
      history.replaceState(null, '', startPageHash());
    }
    renderWorkspaceScreen(focus);
  } else renderAuthMode();
}

const accountForms = new Map([
  ['login', document.querySelector('#login-form')],
  ['register', document.querySelector('#register-form')],
]);
const accountButtons = Array.from(accountForms.values(), form => form.querySelector('button'));
const botVerification = createBotVerification();
let signingIn = false;

function bindPasswordConfirmation(form) {
  const confirmation = form.elements.passwordConfirmation;
  if (!confirmation) return;
  form.addEventListener('input', () => {
    const matches = !confirmation.value || confirmation.value === form.elements.password.value;
    confirmation.setCustomValidity(matches ? '' : 'Passwords must match.');
  });
  form.addEventListener('reset', () => confirmation.setCustomValidity(''));
}

bindPasswordConfirmation(accountForms.get('register'));

function displayAccountDetails(user) {
  settingsAccountName.textContent = user?.name ?? '';
  settingsAccountEmail.textContent = user?.email ?? '';
}

function showAccountSettingsStatus(message = '', error = false) {
  settingsAccountStatus.textContent = message;
  settingsAccountStatus.hidden = !message;
  settingsAccountStatus.classList.toggle('error', error);
  if (message && appearanceSettings.open) settingsAccountStatus.scrollIntoView({ block: 'nearest' });
}

for (const form of settingsAccountForms) {
  bindPasswordConfirmation(form);
  const editor = form.closest('details');
  editor.addEventListener('toggle', () => {
    if (!editor.open) form.reset();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const version = workspaceVersion;
    if (!signedIn || accountUpdateVersion === version) return;
    accountUpdateVersion = version;
    for (const button of settingsAccountButtons) button.disabled = true;
    showAccountSettingsStatus();
    const field = form.dataset.accountChange;
    try {
      const data = Object.fromEntries(new FormData(form));
      const { user } = await api('/auth/' + field, { method: 'PUT', data });
      if (version !== workspaceVersion) return;
      displayAccountDetails(user);
      form.reset();
      editor.open = false;
      if (appearanceSettings.open) {
        editor.querySelector('summary').focus({ preventScroll: true });
        showAccountSettingsStatus(field === 'email' ? 'Email updated.' : 'Password updated.');
      }
    } catch (error) {
      if (version !== workspaceVersion) return;
      if (error.status === 401) handleWorkspaceError(error, version);
      else if (appearanceSettings.open) showAccountSettingsStatus(error.message, true);
      else showStatus(error.message, true);
    } finally {
      if (accountUpdateVersion === version) {
        accountUpdateVersion = null;
        for (const button of settingsAccountButtons) button.disabled = false;
      }
    }
  });
}

appearanceSettings.addEventListener('close', () => {
  if (appearanceSettings.open) return;
  for (const form of settingsAccountForms) {
    form.reset();
    form.closest('details').open = false;
  }
  showAccountSettingsStatus();
});

function renderAuthMode(focus = false) {
  const signUp = location.hash === '#sign-up';
  accountForms.get('login').hidden = signUp;
  accountForms.get('register').hidden = !signUp;
  const action = signUp ? 'register' : 'login';
  botVerification.show(action, accountForms.get(action));
  document.querySelector('#account-title').textContent = signUp ? 'Sign up' : 'Sign in';
  document.querySelector('#account-intro').textContent = signUp
    ? 'Start tracking your spending with SnapSpend.'
    : 'Welcome back to SnapSpend.';
  const toggle = document.querySelector('#auth-toggle');
  toggle.textContent = signUp ? 'Sign in' : 'Sign up';
  toggle.href = signUp ? '#sign-in' : '#sign-up';
  document.querySelector('#auth-prompt').textContent = signUp
    ? 'Already have an account?' : 'New to SnapSpend?';
  if (focus) document.querySelector('#account-title').focus();
}

window.addEventListener('hashchange', () => {
  if (signedIn) {
    renderWorkspaceScreen(true);
    return;
  }
  for (const form of accountForms.values()) form.reset();
  showStatus();
  renderAuthMode(true);
});

for (const link of workspaceLinks) {
  link.addEventListener('click', event => {
    if (link.hash !== location.hash || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    renderWorkspaceScreen(true);
  });
}

for (const [action, form] of accountForms) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (signingIn) return;
    signingIn = true;
    for (const button of accountButtons) button.disabled = true;
    showStatus();
    let submitted = false;
    try {
      const data = Object.fromEntries(new FormData(form));
      const token = botVerification.takeToken(action);
      if (token) data.turnstileToken = token;
      submitted = true;
      const { user } = await api('/auth/' + action, { method: 'POST', data });
      for (const accountForm of accountForms.values()) accountForm.reset();
      enterWorkspace(user, true, action === 'register');
    } catch (error) {
      showStatus(error.message, true);
    } finally {
      if (submitted) botVerification.reset(action);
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
    history.replaceState(null, '', location.pathname + location.search);
    clearWorkspace();
    document.querySelector('#account-title').focus();
    showStatus('You signed out.');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    logout.disabled = false;
  }
});

const categoryDialog = document.querySelector('#categories');
const categoryStatus = document.querySelector('#category-status');
const categoryForm = document.querySelector('#category-form');
const categoryTitle = document.querySelector('#category-form-title');
const categoryList = document.querySelector('#category-list');
const categorySave = document.querySelector('#category-save');
const categoryCancel = document.querySelector('#category-cancel');
const categoryClose = document.querySelector('#category-close');
const categoryDeleteDialog = document.querySelector('#category-delete');
const categoryDeleteName = document.querySelector('#category-delete-name');
let workspaceVersion = 0;
let categoryId = null;
let categoryToDelete = null;

function showCategoryStatus(message = '', error = false) {
  categoryStatus.textContent = message;
  categoryStatus.hidden = !message;
  categoryStatus.classList.toggle('error', error);
}

function openCategoryDialog() {
  if (!categoryDialog.open) categoryDialog.showModal();
}

for (const button of document.querySelectorAll('[data-open-categories]')) {
  button.addEventListener('click', openCategoryDialog);
}
categoryClose.addEventListener('click', () => categoryDialog.close());
categoryDialog.addEventListener('close', () => {
  if (categoryDialog.open) return;
  categoryToDelete = null;
  if (categoryDeleteDialog.open) categoryDeleteDialog.close();
  resetCategoryForm();
  showCategoryStatus();
});

function resetCategoryForm() {
  categoryId = null;
  categoryForm.reset();
  categoryTitle.textContent = 'Add a category';
  categorySave.textContent = 'Add category';
  categoryCancel.hidden = true;
}

function editCategory(category) {
  if (categorySave.disabled) return;
  showCategoryStatus();
  categoryId = category.id;
  categoryForm.elements.name.value = category.name;
  categoryForm.elements.color.value = category.color;
  categoryTitle.textContent = 'Edit category';
  categorySave.textContent = 'Save changes';
  categoryCancel.hidden = false;
  categoryForm.elements.name.focus();
}

function confirmCategoryDeletion(category) {
  if (categorySave.disabled || categoryDeleteDialog.open) return;
  categoryToDelete = category;
  categoryDeleteName.textContent = category.name;
  categoryDeleteDialog.returnValue = 'cancel';
  categoryDeleteDialog.showModal();
}

async function refreshCategories(version) {
  const { categories } = await api('/categories');
  if (version !== workspaceVersion) return;
  fillCategoryOptions(receiptForm.elements.categoryId, 'Category (optional)', categories);
  fillCategoryOptions(receiptFilters.elements.category, 'All categories', categories);
  budgetCategories = categories;
  renderBudgetCategories(budgetPlanner.open || budgetSetup.open);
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
    const remove = element('button', 'Delete', 'secondary category-remove');
    remove.setAttribute('aria-label', 'Delete ' + category.name);
    remove.addEventListener('click', () => confirmCategoryDeletion(category));
    const actions = element('div', null, 'actions');
    actions.append(edit, remove);
    row.append(name, actions);
    return row;
  }));
  if (!categories.length) categoryList.append(element('li', 'No categories yet.', 'empty'));
}

function clearWorkspace() {
  workspaceVersion++;
  categoryToDelete = null;
  if (categoryDeleteDialog.open) categoryDeleteDialog.close();
  if (categoryDialog.open) categoryDialog.close();
  resetCategoryForm();
  categorySave.disabled = false;
  categoryCancel.disabled = false;
  categoryList.replaceChildren();
  resetReceiptWorkspace();
  resetSummary();
  renderAccount(null);
}

function handleWorkspaceError(error, version) {
  if (version !== workspaceVersion) return;
  if (error.status === 401) clearWorkspace();
  showStatus(error.message, true);
}

function enterWorkspace(user, focus = false, setupBudget = false) {
  const version = ++workspaceVersion;
  resetReceiptWorkspace();
  resetSummary();
  renderAccount(user, focus);
  categorySave.disabled = true;
  refreshCategories(version)
    .then(() => {
      if (setupBudget && version === workspaceVersion) openBudgetSetup();
    })
    .catch(error => handleWorkspaceError(error, version))
    .finally(() => {
      if (version === workspaceVersion) categorySave.disabled = false;
    });
  refreshReceipts(version).catch(error => handleWorkspaceError(error, version));
  refreshSummary(version).catch(error => handleWorkspaceError(error, version));
}

categoryCancel.addEventListener('click', resetCategoryForm);
async function mutateCategory(id, options, message) {
  if (categorySave.disabled) return;
  categorySave.disabled = true;
  categoryCancel.disabled = true;
  const version = workspaceVersion;
  showCategoryStatus();
  try {
    await api(id ? '/categories/' + id : '/categories', options);
    if (version !== workspaceVersion) return;
    if (options.method !== 'DELETE' || id === categoryId) resetCategoryForm();
    if (options.method === 'DELETE' && receiptQuery.get('category') === String(id)) receiptQuery.delete('category');
    await refreshCategories(version);
    await Promise.all([refreshReceipts(version), refreshSummary(version)]);
    if (version === workspaceVersion && categoryDialog.open) {
      showCategoryStatus(message);
      if (!categoryDialog.contains(document.activeElement)) categoryClose.focus();
    }
  } catch (error) {
    if (version !== workspaceVersion) return;
    if (error.status === 401 || !categoryDialog.open) handleWorkspaceError(error, version);
    else showCategoryStatus(error.message, true);
  } finally {
    if (version === workspaceVersion) {
      categorySave.disabled = false;
      categoryCancel.disabled = false;
    }
  }
}

categoryForm.addEventListener('submit', event => {
  event.preventDefault();
  const id = categoryId;
  const data = Object.fromEntries(new FormData(categoryForm));
  void mutateCategory(id, { method: id ? 'PUT' : 'POST', data }, id ? 'Category updated.' : 'Category added.');
});

categoryDeleteDialog.addEventListener('close', () => {
  if (categoryDeleteDialog.open) return;
  const category = categoryToDelete;
  categoryToDelete = null;
  if (categoryDialog.open && category && categoryDeleteDialog.returnValue === 'delete') {
    void mutateCategory(category.id, { method: 'DELETE' }, 'Category deleted.');
  }
});

const receiptForm = document.querySelector('#receipt-form');
const purchaseDateInput = receiptForm.elements.purchaseDate;
const receiptTitle = document.querySelector('#receipt-form-title');
const receiptSave = document.querySelector('#receipt-save');
const receiptCancel = document.querySelector('#receipt-cancel');
const receiptFilters = document.querySelector('#receipt-filters');
const receiptExport = document.querySelector('#receipt-export');
const receiptList = document.querySelector('#receipt-list');
const receiptDeleteDialog = document.querySelector('#receipt-delete');
const receiptDeleteDetails = document.querySelector('#receipt-delete-details');
const receiptReviewNote = document.querySelector('#receipt-review-note');
const receiptReviewSource = document.querySelector('#receipt-review-source');
const receiptReviewText = document.querySelector('#receipt-review-text');
const receiptItemFields = document.querySelector('#receipt-item-fields');
const receiptItemTemplate = document.querySelector('#receipt-item-template');
const receiptItemAdd = document.querySelector('#receipt-item-add');
const receiptItemsSubtotal = document.querySelector('#receipt-items-subtotal');
const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
let receiptId = null;
let receiptQuery = new URLSearchParams();
let receiptLoad = 0;
let receiptEditLoad = 0;
let pendingDeletion = null;

function localDate() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return date.getFullYear() + '-' + month + '-' + day;
}

function updatePurchaseDateLimit() {
  purchaseDateInput.max = localDate();
}

function updateFilterDates() {
  const { from, to } = receiptFilters.elements;
  const today = localDate();
  from.max = to.value && to.value < today ? to.value : today;
  to.min = from.value || '1000-01-01';
  to.max = today;
}

async function downloadCsv(query, name) {
  const version = workspaceVersion;
  try {
    const file = await api('/reports/export?' + query);
    if (version !== workspaceVersion) return;
    const link = element('a');
    link.href = URL.createObjectURL(file);
    link.download = 'snapspend-' + name + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch (error) {
    handleWorkspaceError(error, version);
  }
}

function fillCategoryOptions(select, placeholder, categories) {
  const selected = select.value;
  const options = categories.map(category => new Option(category.name, category.id));
  select.replaceChildren(new Option(placeholder, ''), ...options);
  select.value = options.some(option => option.value === selected) ? selected : '';
}

function parseCadCents(value) {
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(value.trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}

function readReceiptItems() {
  return [...receiptItemFields.children].map(row => ({
    name: row.querySelector('[data-item-name]').value,
    quantity: Number(row.querySelector('[data-item-quantity]').value),
    unitPrice: row.querySelector('[data-item-price]').value,
  }));
}

function updateItemsSubtotal() {
  const items = readReceiptItems();
  receiptItemAdd.disabled = items.length >= 50;
  let subtotal = 0;
  for (const { quantity, unitPrice } of items) {
    const cents = parseCadCents(unitPrice);
    if (cents === null || !Number.isInteger(quantity) || quantity < 1 || quantity > 9999) {
      receiptItemsSubtotal.hidden = true;
      return;
    }
    subtotal += quantity * cents;
  }
  receiptItemsSubtotal.hidden = items.length === 0;
  receiptItemsSubtotal.textContent = 'Items subtotal: ' + money.format(subtotal / 100);
}

function appendReceiptItem(item) {
  const row = receiptItemTemplate.content.firstElementChild.cloneNode(true);
  const name = row.querySelector('[data-item-name]');
  name.value = item?.name ?? '';
  row.querySelector('[data-item-quantity]').value = item?.quantity ?? 1;
  row.querySelector('[data-item-price]').value = item ? (item.unitPriceCents / 100).toFixed(2) : '';
  row.querySelector('button').addEventListener('click', () => {
    if (receiptSave.disabled) return;
    const next = row.nextElementSibling ?? row.previousElementSibling;
    row.remove();
    updateItemsSubtotal();
    (next?.querySelector('[data-item-name]') ?? receiptItemAdd).focus();
  });
  receiptItemFields.append(row);
  return name;
}

receiptItemAdd.addEventListener('click', () => {
  if (receiptSave.disabled || receiptItemAdd.disabled) return;
  appendReceiptItem().focus();
  updateItemsSubtotal();
});
receiptItemFields.addEventListener('input', updateItemsSubtotal);

function resetReceiptForm() {
  receiptEditLoad++;
  receiptId = null;
  receiptForm.reset();
  receiptItemFields.replaceChildren();
  updateItemsSubtotal();
  showReceiptReview();
  updatePurchaseDateLimit();
  purchaseDateInput.value = purchaseDateInput.max;
  receiptTitle.textContent = 'Add a receipt';
  receiptSave.textContent = 'Save receipt';
  receiptCancel.hidden = true;
}

function resetReceiptWorkspace() {
  resetReceiptForm();
  receiptSave.disabled = false;
  receiptCancel.disabled = false;
  receiptFilters.reset();
  updateFilterDates();
  receiptExport.disabled = true;
  receiptQuery = new URLSearchParams();
  fillCategoryOptions(receiptForm.elements.categoryId, 'Category (optional)', []);
  fillCategoryOptions(receiptFilters.elements.category, 'All categories', []);
  receiptList.replaceChildren();
  pendingDeletion = null;
  if (receiptDeleteDialog.open) receiptDeleteDialog.close();
  resetPhotoDialog();
  if (photoDialog.open) photoDialog.close();
}

function showReceiptReview(scan, suggestedItems = false) {
  receiptReviewNote.hidden = !scan;
  receiptReviewNote.textContent = suggestedItems
    ? 'Check the suggested items and add any missing entries before saving.'
    : 'Check the suggested details before saving. Fields without a suggestion keep their saved values.';
  receiptReviewSource.hidden = !scan;
  receiptReviewSource.open = false;
  receiptReviewText.textContent = scan?.text ?? '';
}

function editReceipt(receipt, scan) {
  if (receiptSave.disabled) return;
  receiptEditLoad++;
  receiptId = receipt.id;
  const fields = receiptForm.elements;
  fields.merchant.value = scan?.fields.merchant ?? receipt.merchant;
  updatePurchaseDateLimit();
  const suggestedDate = scan?.fields.purchaseDate;
  purchaseDateInput.value = suggestedDate && suggestedDate <= purchaseDateInput.max ? suggestedDate : receipt.purchaseDate;
  fields.amount.value = scan?.fields.amount ?? (receipt.totalCents / 100).toFixed(2);
  fields.categoryId.value = receipt.categoryId ?? '';
  receiptTitle.textContent = scan ? 'Review scanned receipt' : 'Edit receipt';
  const items = receipt.items?.length ? receipt.items : (scan?.items ?? []);
  showReceiptReview(scan, Boolean(scan?.items?.length && !receipt.items?.length));
  receiptSave.textContent = 'Save changes';
  receiptCancel.hidden = false;
  receiptItemFields.replaceChildren();
  for (const item of items) appendReceiptItem(item);
  updateItemsSubtotal();
  fields.merchant.focus();
}

async function loadReceiptForEdit(id) {
  if (receiptSave.disabled) return;
  const version = workspaceVersion;
  const load = ++receiptEditLoad;
  try {
    const { receipt } = await api('/receipts/' + id);
    if (version === workspaceVersion && load === receiptEditLoad) editReceipt(receipt);
  } catch (error) {
    if (load === receiptEditLoad) handleWorkspaceError(error, version);
  }
}

function receiptItemsDisclosure(receipt) {
  const details = element('details', null, 'receipt-items-view');
  const summary = element('summary', 'View items (' + receipt.itemCount + ')');
  const content = element('div', null, 'receipt-items-content');
  content.setAttribute('aria-live', 'polite');
  details.append(summary, content);
  let requested = false;
  details.addEventListener('toggle', async () => {
    if (!details.open || requested) return;
    requested = true;
    const version = workspaceVersion;
    content.textContent = 'Loading items…';
    try {
      const { receipt: loaded } = await api('/receipts/' + receipt.id);
      if (version !== workspaceVersion || !details.isConnected) return;
      if (!loaded.items.length) {
        content.textContent = 'No items in this receipt.';
        return;
      }
      const list = element('ul', null, 'record-list');
      let subtotal = 0;
      for (const { name, quantity, unitPriceCents } of loaded.items) {
        const total = quantity * unitPriceCents;
        subtotal += total;
        const item = element('li', null, 'row');
        const description = element('div', null, 'receipt-item-name');
        description.append(element('strong', name), element('div', quantity + ' × ' + money.format(unitPriceCents / 100), 'muted'));
        item.append(description, element('span', money.format(total / 100), 'amount'));
        list.append(item);
      }
      content.replaceChildren(list, element('p', 'Items subtotal: ' + money.format(subtotal / 100), 'amount'));
    } catch (error) {
      if (version !== workspaceVersion || !details.isConnected) return;
      requested = false;
      if (error.status === 401) handleWorkspaceError(error, version);
      else content.textContent = error.message + ' Close and reopen to retry.';
    }
  });
  return details;
}

async function refreshReceipts(version) {
  if (version !== workspaceVersion) return;
  const load = ++receiptLoad;
  receiptExport.disabled = true;
  const query = receiptQuery;
  let result;
  try {
    result = await api('/receipts?' + query);
  } catch (error) {
    if (version === workspaceVersion && load === receiptLoad) throw error;
    return;
  }
  if (version !== workspaceVersion || load !== receiptLoad) return;

  const { receipts } = result;
  receiptExport.disabled = !receipts.length;
  if (!receipts.length) {
    const message = query.size ? 'No receipts match these filters.' : 'No receipts yet.';
    receiptList.replaceChildren(element('li', message, 'empty'));
    return;
  }

  receiptList.replaceChildren(...receipts.map(receipt => {
    const row = element('li', null, 'receipt-row');
    const identity = element('div', null, 'receipt-identity');
    const name = element('strong', receipt.merchant, 'receipt-name');
    const amount = element('strong', money.format(receipt.totalCents / 100), 'amount');
    const date = element('time', receipt.purchaseDate, 'receipt-date');
    date.dateTime = receipt.purchaseDate;
    const category = element('span', null, 'receipt-category');
    const categoryDot = element('span', null, 'receipt-category-dot');
    categoryDot.setAttribute('aria-hidden', 'true');
    if (receipt.categoryColor) categoryDot.style.backgroundColor = receipt.categoryColor;
    category.append(categoryDot, element('span', receipt.categoryName ?? 'Uncategorized'));
    identity.append(name, category);
    const actions = element('div', null, 'actions');
    const edit = element('button', 'Edit', 'secondary');
    edit.setAttribute('aria-label', 'Edit receipt from ' + receipt.merchant);
    edit.addEventListener('click', () => void loadReceiptForEdit(receipt.id));
    const remove = element('button', 'Delete', 'secondary receipt-remove');
    remove.setAttribute('aria-label', 'Delete receipt from ' + receipt.merchant);
    remove.addEventListener('click', () => confirmReceiptDeletion(receipt, remove));
    const photoLabel = receipt.hasImage ? 'View photo' : 'Add photo';
    const photo = element('button', photoLabel, 'secondary');
    photo.setAttribute('aria-label', photoLabel + ' for ' + receipt.merchant);
    photo.dataset.receiptPhoto = receipt.id;
    photo.addEventListener('click', () => openPhotoDialog(receipt));
    actions.append(edit, photo, remove);
    row.append(identity, date, amount, actions);
    if (receipt.itemCount) row.append(receiptItemsDisclosure(receipt));
    return row;
  }));
  return receipts.length;
}

async function applyReceiptFilters(exportCsv = false) {
  const version = workspaceVersion;
  const query = new URLSearchParams();
  for (const [key, value] of new FormData(receiptFilters)) {
    if (value.trim()) query.set(key, value.trim());
  }
  showStatus();
  if (exportCsv && query.toString() === receiptQuery.toString() && receiptList.querySelector('.receipt-row')) {
    return downloadCsv(query, 'receipts');
  }
  receiptQuery = query;
  try {
    const count = await refreshReceipts(version);
    if (exportCsv && count) await downloadCsv(query, 'receipts');
  } catch (error) {
    handleWorkspaceError(error, version);
  }
}

receiptFilters.addEventListener('focusin', updateFilterDates);
receiptFilters.addEventListener('input', () => {
  updateFilterDates();
  receiptExport.disabled = false;
});
receiptFilters.addEventListener('submit', event => {
  event.preventDefault();
  void applyReceiptFilters(event.submitter === receiptExport);
});
document.querySelector('#receipt-clear-filters').addEventListener('click', () => {
  receiptFilters.reset();
  updateFilterDates();
  void applyReceiptFilters();
});

async function mutateReceipt(path, options, reset, message) {
  const version = workspaceVersion;
  receiptEditLoad++;
  receiptSave.disabled = true;
  receiptCancel.disabled = true;
  showStatus();
  try {
    await api(path, options);
    if (version !== workspaceVersion) return;
    if (reset) resetReceiptForm();
    await Promise.all([refreshReceipts(version), refreshSummary(version)]);
    if (version === workspaceVersion) showStatus(message);
  } catch (error) {
    handleWorkspaceError(error, version);
  } finally {
    if (version === workspaceVersion) {
      receiptSave.disabled = false;
      receiptCancel.disabled = false;
    }
  }
}

function confirmReceiptDeletion(receipt, button) {
  if (receiptSave.disabled || receiptDeleteDialog.open) return;
  pendingDeletion = { receipt, button };
  const details = [receipt.merchant, receipt.purchaseDate, money.format(receipt.totalCents / 100)];
  receiptDeleteDetails.textContent = details.join(' · ') + (receipt.hasImage ? '. The attached photo will also be deleted.' : '');
  receiptDeleteDialog.returnValue = 'cancel';
  receiptDeleteDialog.showModal();
}

receiptDeleteDialog.addEventListener('close', () => {
  if (receiptDeleteDialog.open) return;
  const selection = pendingDeletion;
  pendingDeletion = null;
  if (selection && receiptDeleteDialog.returnValue === 'delete') {
    void deleteReceipt(selection.receipt, selection.button);
  }
});

async function deleteReceipt(receipt, button) {
  if (receiptSave.disabled) return;
  button.disabled = true;
  await mutateReceipt('/receipts/' + receipt.id, { method: 'DELETE' },
    receiptId === receipt.id, 'Receipt deleted.');
  button.disabled = false;
}

receiptCancel.addEventListener('click', resetReceiptForm);
purchaseDateInput.addEventListener('focus', updatePurchaseDateLimit);
receiptForm.addEventListener('submit', event => {
  event.preventDefault();
  if (receiptSave.disabled) return;
  const id = receiptId;
  const data = Object.fromEntries(new FormData(receiptForm));
  data.items = readReceiptItems();
  void mutateReceipt(id ? '/receipts/' + id : '/receipts', { method: id ? 'PUT' : 'POST', data },
    true, id ? 'Receipt updated.' : 'Receipt added.');
});

const photoDialog = document.querySelector('#receipt-photo');
const photoTitle = document.querySelector('#receipt-photo-title');
const photoPreview = document.querySelector('#photo-preview');
const photoStatus = document.querySelector('#photo-status');
const photoForm = document.querySelector('#photo-form');
const photoClose = document.querySelector('#photo-close');
const photoSave = document.querySelector('#photo-save');
const photoRemove = document.querySelector('#photo-remove');
const photoScan = document.querySelector('#photo-scan');
const photoScanStart = document.querySelector('#photo-scan-start');
const photoScanReview = document.querySelector('#photo-scan-review');
const photoScanStatus = document.querySelector('#photo-scan-status');
const photoScanResult = document.querySelector('#photo-scan-result');
const photoScanText = document.querySelector('#photo-scan-text');
const photoTypes = new Set(['image/jpeg', 'image/png']);
let photoReceipt = null;
let photoRevision = 0;
let photoScanDraft = null;

function photoPath(receipt) {
  return '/receipts/' + receipt.id + '/image';
}

function showPhotoStatus(message = '', error = false) {
  photoStatus.textContent = message;
  photoStatus.hidden = !message;
  photoStatus.classList.toggle('error', error);
}

function setPhotoBusy(busy) {
  for (const control of [photoClose, photoSave, photoRemove, photoForm.elements.image, photoScanStart, photoScanReview]) {
    control.disabled = busy;
  }
}

function clearPhotoScan() {
  photoScanDraft = null;
  photoScanReview.hidden = true;
  photoScanText.value = '';
  photoScanResult.hidden = true;
  photoScanStatus.hidden = true;
  photoScanStatus.textContent = '';
  photoScanStatus.classList.remove('error');
}

function renderPhoto() {
  const hasPhoto = Boolean(photoReceipt?.hasImage);
  photoPreview.hidden = !hasPhoto;
  photoForm.hidden = hasPhoto;
  photoRemove.hidden = !hasPhoto;
  photoScan.hidden = !hasPhoto;
  clearPhotoScan();
  if (hasPhoto) {
    photoPreview.src = '/api' + photoPath(photoReceipt) + '?v=' + (++photoRevision);
  } else {
    photoPreview.removeAttribute('src');
  }
}

function resetPhotoDialog() {
  photoReceipt = null;
  photoForm.reset();
  setPhotoBusy(false);
  showPhotoStatus();
  renderPhoto();
}

function openPhotoDialog(receipt) {
  photoReceipt = receipt;
  photoTitle.textContent = 'Receipt photo from ' + receipt.merchant;
  renderPhoto();
  photoDialog.showModal();
}

async function changePhoto(file) {
  if (!photoReceipt || photoSave.disabled) return;
  const receipt = photoReceipt;
  const version = workspaceVersion;
  setPhotoBusy(true);
  showPhotoStatus();
  try {
    await api(photoPath(receipt), file ? { method: 'PUT', file } : { method: 'DELETE' });
    if (version !== workspaceVersion) return;
    receipt.hasImage = Boolean(file);
    photoForm.reset();
    showPhotoStatus(file ? 'Photo saved.' : 'Photo removed.');
    renderPhoto();
    await refreshReceipts(version);
  } catch (error) {
    if (version !== workspaceVersion) return;
    if (error.status === 401) handleWorkspaceError(error, version);
    else showPhotoStatus(error.message, true);
  } finally {
    if (version === workspaceVersion) setPhotoBusy(false);
  }
}

photoClose.addEventListener('click', () => photoDialog.close());
photoDialog.addEventListener('cancel', event => {
  if (photoSave.disabled) event.preventDefault();
});
photoDialog.addEventListener('close', () => {
  if (photoDialog.open) return;
  const id = photoReceipt?.id;
  resetPhotoDialog();
  if (id) receiptList.querySelector('[data-receipt-photo="' + id + '"]')?.focus();
});
photoPreview.addEventListener('error', () => {
  if (!photoDialog.open || !photoReceipt?.hasImage) return;
  photoPreview.hidden = true;
  showPhotoStatus('Could not display this photo. Remove it and upload a JPEG or PNG.', true);
});
photoForm.addEventListener('submit', event => {
  event.preventDefault();
  const file = photoForm.elements.image.files[0];
  if (!file || !photoTypes.has(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
    showPhotoStatus('Choose a JPEG or PNG file up to 5 MiB.', true);
    return;
  }
  void changePhoto(file);
});
photoRemove.addEventListener('click', () => {
  if (confirm('Remove the photo from this receipt?')) void changePhoto(null);
});

photoScanStart.addEventListener('click', async () => {
  if (!photoReceipt?.hasImage || photoScanStart.disabled) return;
  const version = workspaceVersion;
  const receipt = photoReceipt;
  setPhotoBusy(true);
  clearPhotoScan();
  photoScanStatus.hidden = false;
  photoScanStatus.textContent = 'Reading the photo…';
  try {
    const { text, fields, items = [] } = await api('/receipts/' + receipt.id + '/scan', { method: 'POST' });
    if (version !== workspaceVersion || photoReceipt !== receipt) return;
    if (items.length || (fields && Object.values(fields).some(Boolean))) {
      photoScanDraft = { text, fields, items };
      photoScanReview.hidden = false;
    }
    photoScanText.value = text;
    photoScanResult.hidden = !text;
    photoScanStatus.textContent = 'No text found. Try a sharper photo with good lighting.';
    if (text) {
      photoScanStatus.textContent = photoScanDraft
        ? 'Text recognized. Review the suggested details before saving.'
        : 'Text recognized, but no receipt details could be suggested.';
    }
  } catch (error) {
    if (version !== workspaceVersion || photoReceipt !== receipt) return;
    if (error.status === 401) handleWorkspaceError(error, version);
    else {
      photoScanStatus.classList.add('error');
      photoScanStatus.textContent = error.message;
    }
  } finally {
    if (version === workspaceVersion && photoReceipt === receipt) setPhotoBusy(false);
  }
});

photoScanReview.addEventListener('click', async () => {
  if (!photoReceipt || !photoScanDraft || photoScanReview.disabled || receiptSave.disabled) return;
  const version = workspaceVersion;
  const sourceReceipt = photoReceipt;
  const scan = photoScanDraft;
  setPhotoBusy(true);
  try {
    const { receipt } = await api('/receipts/' + sourceReceipt.id);
    if (version !== workspaceVersion || photoReceipt !== sourceReceipt) return;
    if (!receipt.hasImage) {
      sourceReceipt.hasImage = false;
      renderPhoto();
      showPhotoStatus('The photo was removed. Attach a photo to scan it again.', true);
      return;
    }
    resetPhotoDialog();
    photoDialog.close();
    editReceipt(receipt, scan);
  } catch (error) {
    if (version !== workspaceVersion || photoReceipt !== sourceReceipt) return;
    if (error.status === 401) handleWorkspaceError(error, version);
    else showPhotoStatus(error.message, true);
  } finally {
    if (version === workspaceVersion && photoReceipt === sourceReceipt) setPhotoBusy(false);
  }
});

const overview = document.querySelector('#overview-screen');
const reportMonthButton = document.querySelector('#report-month');
const reportMonthLabel = document.querySelector('#report-month-label');
const monthExport = document.querySelector('#month-export');
const monthPicker = reportMonthButton.closest('.month-picker');
const monthPopover = document.querySelector('#month-popover');
const monthOptions = document.querySelector('#month-options');
const monthYearLabel = document.querySelector('#month-picker-year');
const previousMonthYear = document.querySelector('#month-prev-year');
const nextMonthYear = document.querySelector('#month-next-year');
const summaryView = document.querySelector('#summary');
const overviewDetails = document.querySelector('#overview-details');
const spendingChart = document.querySelector('#spending-chart');
const budgetPanel = document.querySelector('#budget-panel');
const budgetEmpty = document.querySelector('#budget-empty');
const budgetProgress = document.querySelector('#budget-progress');
const budgetSpent = document.querySelector('#budget-spent');
const budgetMeter = document.querySelector('#budget-meter');
const budgetBalance = document.querySelector('#budget-balance');
const budgetSettings = document.querySelector('#budget-settings');
const budgetToggle = document.querySelector('#budget-toggle');
const budgetForm = document.querySelector('#budget-form');
const budgetFields = budgetForm.querySelector('fieldset');
const budgetLimit = budgetForm.elements.limit;
const budgetRemove = document.querySelector('#budget-remove');
const budgetCalculator = document.querySelector('#budget-calculator');
const budgetCalculatorForm = document.querySelector('#budget-calculator-form');
const budgetPlanner = document.querySelector('#budget-planner');
const budgetPlanToggle = document.querySelector('#budget-plan-toggle');
const budgetPlanForm = document.querySelector('#budget-plan-form');
const budgetPlanFields = budgetPlanForm.querySelector('fieldset');
const budgetPlanCategories = document.querySelector('#budget-plan-categories');
const budgetPlanTotal = document.querySelector('#budget-plan-total');
const budgetIncomeLabel = document.querySelector('#budget-income-label');
const budgetPlanIncomeBalance = document.querySelector('#budget-plan-income-balance');
const budgetAllocationList = document.querySelector('#budget-allocation-list');
const budgetError = document.querySelector('#budget-error');
const budgetSetup = document.querySelector('#budget-setup');
const budgetSetupFields = document.querySelector('#budget-setup-fields');
const budgetSetupSkip = document.querySelector('#budget-setup-skip');
const budgetCategoryLink = document.querySelector('#budget-category-link');
const percent = new Intl.NumberFormat('en-CA', { style: 'percent', maximumFractionDigits: 1 });
const fullMonthName = new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortMonthName = new Intl.DateTimeFormat('en-CA', { month: 'short', timeZone: 'UTC' });
let reportMonth;
let summaryLoad = 0;
let monthSwipe = null;
let pickerYear;
let spendingMonths = new Set();
let budgetCents = null;
let monthTotalCents = 0;
let budgetCategories = [];
let budgetAllocations = [];
let spendingGroups = [];

function currentReportMonth() {
  return localDate().slice(0, 7);
}

function updateMonthLabel() {
  const label = fullMonthName.format(new Date(reportMonth + '-01T00:00:00Z'));
  reportMonthLabel.textContent = label;
  reportMonthButton.setAttribute('aria-label', 'Month: ' + label);
}

function closeMonthPicker(restoreFocus = false) {
  if (monthPopover.hidden) return;
  monthPopover.hidden = true;
  reportMonthButton.setAttribute('aria-expanded', 'false');
  if (restoreFocus) reportMonthButton.focus();
}

function renderMonthOptions() {
  const current = currentReportMonth();
  const focusedMonth = document.activeElement?.dataset.month;
  monthYearLabel.textContent = pickerYear;
  previousMonthYear.disabled = pickerYear <= 1000;
  nextMonthYear.disabled = pickerYear >= Number(current.slice(0, 4));
  const buttons = Array.from({ length: 12 }, (_, index) => {
    const month = pickerYear + '-' + String(index + 1).padStart(2, '0');
    const date = new Date(month + '-01T00:00:00Z');
    const hasSpending = spendingMonths.has(month);
    const button = element('button', shortMonthName.format(date), 'secondary month-option');
    button.type = 'button';
    button.dataset.month = month;
    button.disabled = month > current;
    button.toggleAttribute('data-spending', hasSpending);
    button.setAttribute('aria-pressed', String(month === reportMonth));
    button.setAttribute('aria-label', fullMonthName.format(date) + (hasSpending ? ', has spending' : ''));
    return button;
  });
  monthOptions.replaceChildren(...buttons);
  if (focusedMonth) buttons.find(button => button.dataset.month === focusedMonth)?.focus();
}

function resetSummary() {
  closeBudgetSetup(false);
  reportMonth = currentReportMonth();
  spendingMonths = new Set();
  closeMonthPicker();
  updateMonthLabel();
  monthSwipe = null;
  summaryView.replaceChildren();
  spendingChart.replaceChildren();
  overviewDetails.hidden = true;
  budgetCents = null;
  monthTotalCents = 0;
  budgetCategories = [];
  budgetAllocations = [];
  spendingGroups = [];
  budgetFields.disabled = false;
  budgetPlanFields.disabled = false;
  budgetSetupSkip.disabled = false;
  budgetSettings.open = false;
  budgetPlanner.open = false;
  resetBudgetForms();
  resetBudgetPlan();
  renderBudget();
}

function renderBudget() {
  const hasBudget = budgetCents !== null;
  budgetEmpty.hidden = hasBudget;
  budgetProgress.hidden = !hasBudget;
  budgetRemove.hidden = !hasBudget;
  budgetToggle.textContent = hasBudget ? 'Edit budget' : 'Set budget';
  budgetPlanToggle.textContent = budgetAllocations.length ? 'Edit category plan' : 'Plan by category';
  const spentByCategory = new Map(spendingGroups.map(group => [group.categoryId, group.totalCents]));
  budgetAllocationList.hidden = !budgetAllocations.length;
  budgetAllocationList.replaceChildren(...budgetAllocations.map(({ categoryId, name, limitCents }) => {
    const spent = spentByCategory.get(categoryId) ?? 0;
    const row = element('li', null, 'row');
    const amounts = money.format(spent / 100) + ' of ' + money.format(limitCents / 100) + ' spent';
    row.append(element('span', name), element('span', amounts, spent > limitCents ? 'amount budget-over' : 'amount muted'));
    return row;
  }));
  if (!hasBudget) {
    budgetSpent.textContent = budgetBalance.textContent = '';
    budgetMeter.value = 0;
    budgetMeter.removeAttribute('aria-valuetext');
    return;
  }

  const share = monthTotalCents / budgetCents;
  const remaining = budgetCents - monthTotalCents;
  const balance = money.format(Math.abs(remaining) / 100);
  budgetProgress.dataset.state = share > 1 ? 'over' : share > .75 ? 'near' : 'within';
  budgetSpent.textContent = money.format(monthTotalCents / 100) + ' of ' + money.format(budgetCents / 100) + ' spent';
  budgetMeter.value = Math.min(100, share * 100);
  budgetMeter.setAttribute('aria-valuetext', percent.format(share) + ' of budget spent');
  budgetBalance.textContent = remaining < 0 ? balance + ' over budget' : balance + ' left this month';
}

function showBudgetError(message = '') {
  budgetError.textContent = message;
  budgetError.hidden = !message;
}

function resetBudgetForms() {
  budgetLimit.value = budgetCents === null ? '' : (budgetCents / 100).toFixed(2);
  budgetCalculatorForm.reset();
  budgetCalculator.open = false;
  showBudgetError();
}

function readBudgetPlan() {
  const allocations = [];
  for (const input of budgetPlanCategories.querySelectorAll('input')) {
    const limitCents = parseCadCents(input.value);
    if (limitCents === null && input.value.trim()) return null;
    if (limitCents) allocations.push({ categoryId: Number(input.name), limitCents });
  }
  return allocations;
}

function renderBudgetPlanTotal() {
  const allocations = readBudgetPlan();
  const total = allocations?.reduce((sum, item) => sum + item.limitCents, 0);
  budgetPlanTotal.textContent = total === undefined ? 'Check the amounts in your plan.'
    : 'Planned monthly total: ' + money.format(total / 100);
  const income = parseCadCents(budgetPlanForm.elements.planIncome.value);
  budgetPlanIncomeBalance.textContent = '';
  if (income === null || !total) return;
  const difference = income - total;
  budgetPlanIncomeBalance.toggleAttribute('data-over', difference < 0);
  budgetPlanIncomeBalance.textContent = money.format(Math.abs(difference) / 100) +
    (difference < 0 ? ' above your income' : ' left after planned spending');
}

function renderBudgetCategories(keepDraft = false) {
  const draft = keepDraft ? new FormData(budgetPlanForm) : new FormData();
  const saved = new Map(budgetAllocations.map(item => [item.categoryId, item.limitCents]));
  budgetPlanCategories.replaceChildren(...budgetCategories.map(({ id, name }) => {
    const label = element('label', name);
    const input = element('input');
    input.name = String(id);
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.placeholder = '0.00';
    input.value = draft.get(input.name) ?? (saved.has(id) ? (saved.get(id) / 100).toFixed(2) : '');
    label.append(input);
    return label;
  }));
  renderBudgetPlanTotal();
}

function resetBudgetPlan() {
  budgetPlanForm.reset();
  budgetIncomeLabel.textContent = 'Monthly take-home income (optional, CAD)';
  renderBudgetCategories();
}

function openBudgetSetup() {
  resetBudgetPlan();
  budgetCategoryLink.hidden = true;
  budgetSetupFields.append(budgetPlanForm, budgetError);
  budgetSetup.showModal();
}

function closeBudgetSetup(restoreFocus = true) {
  if (!budgetSetup.open) return;
  budgetSetup.close();
  budgetPlanner.append(budgetPlanForm);
  budgetPanel.append(budgetError);
  budgetCategoryLink.hidden = false;
  resetBudgetPlan();
  showBudgetError();
  if (restoreFocus) renderWorkspaceScreen(true);
}

budgetSetupSkip.addEventListener('click', () => closeBudgetSetup());
budgetSetup.addEventListener('cancel', event => {
  event.preventDefault();
  if (!budgetSetupSkip.disabled) closeBudgetSetup();
});

budgetPlanner.addEventListener('toggle', () => {
  if (!budgetPlanner.open) {
    resetBudgetPlan();
    showBudgetError();
  }
});
budgetPlanForm.elements.work.addEventListener('change', event => {
  budgetIncomeLabel.textContent = event.target.value === 'no'
    ? 'Monthly income from other sources (optional, CAD)' : 'Monthly take-home income (optional, CAD)';
});
budgetPlanForm.addEventListener('input', renderBudgetPlanTotal);
budgetPlanForm.addEventListener('submit', event => {
  event.preventDefault();
  const income = budgetPlanForm.elements.planIncome.value.trim();
  if (income && parseCadCents(income) === null) {
    showBudgetError('Enter a valid monthly income or leave it blank.');
    return;
  }
  const allocations = readBudgetPlan();
  const total = allocations?.reduce((sum, item) => sum + item.limitCents, 0);
  if (!total || total > 999999999) {
    showBudgetError('Enter valid amounts and a positive planned total under $10,000,000.');
    return;
  }
  void saveBudget('PUT', { budgetCents: total, allocations }, budgetPlanner);
});

budgetSettings.addEventListener('toggle', () => {
  if (!budgetSettings.open) resetBudgetForms();
});

budgetCalculatorForm.addEventListener('submit', event => {
  event.preventDefault();
  if (budgetFields.disabled) return;
  const income = parseCadCents(budgetCalculatorForm.elements.income.value);
  const savings = parseCadCents(budgetCalculatorForm.elements.savings.value);
  if (income === null || savings === null || savings >= income) {
    showBudgetError('Enter a valid income and a smaller amount to keep. Enter 0 if you have no savings goal.');
    return;
  }
  budgetLimit.value = ((income - savings) / 100).toFixed(2);
  budgetCalculatorForm.reset();
  budgetCalculator.open = false;
  showBudgetError();
  budgetLimit.focus();
});

async function saveBudget(method, data, editor = budgetSettings) {
  if (budgetFields.disabled) return;
  const version = workspaceVersion;
  budgetFields.disabled = true;
  budgetPlanFields.disabled = true;
  budgetSetupSkip.disabled = true;
  showBudgetError();
  try {
    const result = await api('/budget', { method, data });
    if (version !== workspaceVersion) return;
    budgetCents = result.budgetCents;
    budgetAllocations = result.allocations ?? [];
    renderBudget();
    resetBudgetForms();
    resetBudgetPlan();
    budgetSettings.open = false;
    budgetPlanner.open = false;
    if (budgetSetup.open) closeBudgetSetup();
    else if (!overview.hidden) editor.querySelector('summary').focus();
    refreshSummary(version).catch(error => handleWorkspaceError(error, version));
  } catch (error) {
    if (version !== workspaceVersion) return;
    if (error.status === 401) handleWorkspaceError(error, version);
    else {
      if (!budgetSetup.open) editor.open = true;
      showBudgetError(error.message);
    }
  } finally {
    if (version === workspaceVersion) {
      budgetFields.disabled = false;
      budgetPlanFields.disabled = false;
      budgetSetupSkip.disabled = false;
    }
  }
}

budgetForm.addEventListener('submit', event => {
  event.preventDefault();
  const cents = parseCadCents(budgetLimit.value);
  if (!cents) {
    showBudgetError('Enter a positive monthly limit with up to two decimal places.');
    return;
  }
  void saveBudget('PUT', { budgetCents: cents });
});
budgetRemove.addEventListener('click', () => void saveBudget('DELETE'));

function categoryChart(groups, totalCents) {
  const layout = element('div', null, 'category-chart');
  const canvas = element('canvas');
  canvas.width = canvas.height = 320;
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d');
  if (context) {
    const center = canvas.width / 2;
    const radius = 122;
    const fullCircle = Math.PI * 2;
    context.lineWidth = 34;
    context.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--border').trim();
    context.beginPath();
    context.arc(center, center, radius, 0, fullCircle);
    context.stroke();
    let angle = -Math.PI / 2;
    for (const group of groups) {
      const end = angle + fullCircle * group.totalCents / totalCents;
      context.strokeStyle = group.color;
      context.beginPath();
      context.arc(center, center, radius, angle, end);
      context.stroke();
      angle = end;
    }
  }
  layout.append(canvas);

  if (!groups.length) {
    layout.append(element('p', 'No receipts for this month.', 'empty'));
  } else {
    const legend = element('ul', null, 'chart-legend');
    for (const group of groups) {
      const item = element('li');
      const name = element('span', group.name, 'category-name');
      const swatch = element('span', null, 'swatch');
      swatch.style.backgroundColor = group.color;
      swatch.setAttribute('aria-hidden', 'true');
      name.prepend(swatch);
      const value = element('span', null, 'chart-value');
      value.append(element('strong', money.format(group.totalCents / 100), 'amount'),
        element('span', percent.format(group.totalCents / totalCents), 'chart-share'));
      item.append(name, value);
      legend.append(item);
    }
    layout.append(legend);
  }
  return layout;
}

async function refreshSummary(version) {
  if (version !== workspaceVersion) return;
  const load = ++summaryLoad;
  monthExport.disabled = true;
  const query = new URLSearchParams({ month: reportMonth });
  let result;
  try {
    result = await api('/reports/summary?' + query);
  } catch (error) {
    if (version === workspaceVersion && load === summaryLoad) throw error;
    return;
  }
  if (version !== workspaceVersion || load !== summaryLoad) return;

  const { totalCents, receiptCount, groups } = result;
  monthExport.disabled = !receiptCount;
  spendingMonths = new Set(result.monthsWithSpending);
  if (!monthPopover.hidden) renderMonthOptions();
  budgetCents = result.budgetCents ?? null;
  budgetAllocations = result.allocations ?? [];
  spendingGroups = groups;
  monthTotalCents = totalCents;
  const figures = [
    ['Total spent', money.format(totalCents / 100)],
    ['Receipts', receiptCount],
    ['Top category', groups[0]?.name ?? '—'],
  ];
  const cards = figures.map(([label, value]) => {
    const card = element('div', null, 'panel');
    card.append(element('div', label, 'muted'), element('p', value, 'stat amount'));
    return card;
  });

  summaryView.replaceChildren(...cards);
  spendingChart.replaceChildren(categoryChart(groups, totalCents));
  renderBudget();
  if (!budgetSettings.open) resetBudgetForms();
  if (!budgetPlanner.open && !budgetSetup.open) renderBudgetCategories();
  overviewDetails.hidden = false;
}

document.addEventListener('snapspend:themechange', () => {
  if (overviewDetails.hidden) return;
  spendingChart.replaceChildren(categoryChart(spendingGroups, monthTotalCents));
});

function selectReportMonth(month) {
  if (month > currentReportMonth()) return;
  if (month === reportMonth) return;
  reportMonth = month;
  updateMonthLabel();
  const version = workspaceVersion;
  showStatus();
  refreshSummary(version).catch(error => handleWorkspaceError(error, version));
}

monthExport.addEventListener('click', () => {
  const [year, month] = reportMonth.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const today = localDate();
  const query = new URLSearchParams({ from: reportMonth + '-01', to: lastDay < today ? lastDay : today });
  void downloadCsv(query, reportMonth);
});

reportMonthButton.addEventListener('click', () => {
  if (!monthPopover.hidden) {
    closeMonthPicker();
    return;
  }
  pickerYear = Number(reportMonth.slice(0, 4));
  renderMonthOptions();
  monthPopover.hidden = false;
  reportMonthButton.setAttribute('aria-expanded', 'true');
  monthOptions.querySelector('[aria-pressed="true"]')?.focus();
});

function shiftMonthYear(direction, button) {
  pickerYear += direction;
  renderMonthOptions();
  if (button.disabled) monthOptions.querySelector('button:enabled')?.focus();
}

previousMonthYear.addEventListener('click', () => shiftMonthYear(-1, previousMonthYear));
nextMonthYear.addEventListener('click', () => shiftMonthYear(1, nextMonthYear));
monthOptions.addEventListener('click', event => {
  const option = event.target.closest('button[data-month]');
  if (!option || option.disabled) return;
  selectReportMonth(option.dataset.month);
  closeMonthPicker(true);
});
monthPicker.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || monthPopover.hidden) return;
  event.preventDefault();
  closeMonthPicker(true);
});
monthPicker.addEventListener('focusout', event => {
  if (event.relatedTarget && !monthPicker.contains(event.relatedTarget)) closeMonthPicker();
});
document.addEventListener('pointerdown', event => {
  if (!monthPicker.contains(event.target)) closeMonthPicker();
});

overview.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'touch') return;
  monthSwipe = event.isPrimary && !budgetPanel.contains(event.target) && !monthPicker.contains(event.target)
    ? { id: event.pointerId, x: event.clientX, y: event.clientY }
    : null;
});
overview.addEventListener('pointercancel', () => { monthSwipe = null; });
overview.addEventListener('pointerup', event => {
  if (monthSwipe?.id !== event.pointerId) return;
  const horizontal = event.clientX - monthSwipe.x;
  const vertical = event.clientY - monthSwipe.y;
  monthSwipe = null;
  if (Math.abs(horizontal) < 55 || Math.abs(horizontal) < Math.abs(vertical) * 1.5) return;

  const [year, month] = reportMonth.split('-').map(Number);
  const index = year * 12 + month - 1 + (horizontal < 0 ? 1 : -1);
  if (index < 1000 * 12 || index >= 10_000 * 12) return;
  selectReportMonth(Math.floor(index / 12) + '-' + String(index % 12 + 1).padStart(2, '0'));
});

try {
  const { user } = await api('/auth/me');
  enterWorkspace(user);
} catch (error) {
  renderAccount(null);
  if (error.status !== 401) showStatus(error.message, true);
}
