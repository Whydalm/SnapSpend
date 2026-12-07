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
  const value = await response.json();
  if (!response.ok) {
    const error = new Error(value.error || 'The request failed.');
    error.status = response.status;
    throw error;
  }
  return value;
}

let signedIn = false;

function renderAccount(user) {
  signedIn = Boolean(user);
  document.body.classList.toggle('auth-page', !signedIn);
  document.querySelector('#auth-navigation').hidden = signedIn;
  document.querySelector('#account').hidden = Boolean(user);
  for (const id of ['workspace', 'navigation', 'logout']) {
    document.getElementById(id).hidden = !user;
  }
  if (!signedIn) renderAuthMode();
}

const accountForms = new Map([
  ['login', document.querySelector('#login-form')],
  ['register', document.querySelector('#register-form')],
]);
const accountButtons = Array.from(accountForms.values(), form => form.querySelector('button'));
let signingIn = false;

function renderAuthMode(focus = false) {
  const signUp = location.hash === '#sign-up';
  accountForms.get('login').hidden = signUp;
  accountForms.get('register').hidden = !signUp;
  document.querySelector('#account-title').textContent = signUp ? 'Create an account' : 'Sign in';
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
  if (signedIn) return;
  for (const form of accountForms.values()) form.reset();
  showStatus();
  renderAuthMode(true);
});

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
  fillCategoryOptions(receiptForm.elements.categoryId, 'Uncategorized', categories);
  fillCategoryOptions(receiptFilters.elements.category, 'All categories', categories);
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
  resetReceiptWorkspace();
  resetSummary();
  renderAccount(null);
}

function handleWorkspaceError(error, version) {
  if (version !== workspaceVersion) return;
  if (error.status === 401) clearWorkspace();
  showStatus(error.message, true);
}

function enterWorkspace(user) {
  const version = ++workspaceVersion;
  resetReceiptWorkspace();
  resetSummary();
  renderAccount(user);
  categorySave.disabled = true;
  refreshCategories(version)
    .catch(error => handleWorkspaceError(error, version))
    .finally(() => {
      if (version === workspaceVersion) categorySave.disabled = false;
    });
  refreshReceipts(version).catch(error => handleWorkspaceError(error, version));
  refreshSummary(version).catch(error => handleWorkspaceError(error, version));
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
    await Promise.all([refreshReceipts(version), refreshSummary(version)]);
    if (version === workspaceVersion) showStatus(id ? 'Category updated.' : 'Category added.');
  } catch (error) {
    handleWorkspaceError(error, version);
  } finally {
    if (version === workspaceVersion) {
      categorySave.disabled = false;
      categoryCancel.disabled = false;
    }
  }
});

const receiptForm = document.querySelector('#receipt-form');
const receiptTitle = document.querySelector('#receipt-form-title');
const receiptSave = document.querySelector('#receipt-save');
const receiptCancel = document.querySelector('#receipt-cancel');
const receiptFilters = document.querySelector('#receipt-filters');
const receiptList = document.querySelector('#receipt-list');
const receiptDeleteDialog = document.querySelector('#receipt-delete');
const receiptDeleteDetails = document.querySelector('#receipt-delete-details');
const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
let receiptId = null;
let receiptQuery = new URLSearchParams();
let receiptLoad = 0;
let pendingDeletion = null;

function localDate() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return date.getFullYear() + '-' + month + '-' + day;
}

function fillCategoryOptions(select, placeholder, categories) {
  const selected = select.value;
  const options = categories.map(category => new Option(category.name, category.id));
  select.replaceChildren(new Option(placeholder, ''), ...options);
  select.value = options.some(option => option.value === selected) ? selected : '';
}

function resetReceiptForm() {
  receiptId = null;
  receiptForm.reset();
  receiptForm.elements.purchaseDate.value = localDate();
  receiptTitle.textContent = 'Add a receipt';
  receiptSave.textContent = 'Save receipt';
  receiptCancel.hidden = true;
}

function resetReceiptWorkspace() {
  resetReceiptForm();
  receiptSave.disabled = false;
  receiptCancel.disabled = false;
  receiptFilters.reset();
  receiptQuery = new URLSearchParams();
  fillCategoryOptions(receiptForm.elements.categoryId, 'Uncategorized', []);
  fillCategoryOptions(receiptFilters.elements.category, 'All categories', []);
  receiptList.replaceChildren();
  pendingDeletion = null;
  if (receiptDeleteDialog.open) receiptDeleteDialog.close();
  resetPhotoDialog();
  if (photoDialog.open) photoDialog.close();
}

function editReceipt(receipt) {
  if (receiptSave.disabled) return;
  receiptId = receipt.id;
  const fields = receiptForm.elements;
  fields.merchant.value = receipt.merchant;
  fields.purchaseDate.value = receipt.purchaseDate;
  fields.amount.value = (receipt.totalCents / 100).toFixed(2);
  fields.categoryId.value = receipt.categoryId ?? '';
  receiptTitle.textContent = 'Edit receipt';
  receiptSave.textContent = 'Save changes';
  receiptCancel.hidden = false;
  fields.merchant.focus();
}

async function refreshReceipts(version) {
  if (version !== workspaceVersion) return;
  const load = ++receiptLoad;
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
  if (!receipts.length) {
    const filtered = query.get('search')?.trim() || query.get('category');
    const message = filtered ? 'No receipts match these filters.' : 'No receipts yet.';
    receiptList.replaceChildren(element('li', message, 'empty'));
    return;
  }

  receiptList.replaceChildren(...receipts.map(receipt => {
    const row = element('li', null, 'row');
    const detail = element('div');
    detail.append(element('strong', receipt.merchant, 'receipt-name'),
      element('span', receipt.purchaseDate + ' · ' + (receipt.categoryName ?? 'Uncategorized'), 'receipt-detail'));
    const actions = element('div', null, 'actions');
    const edit = element('button', 'Edit', 'secondary');
    edit.setAttribute('aria-label', 'Edit receipt from ' + receipt.merchant);
    edit.addEventListener('click', () => editReceipt(receipt));
    const remove = element('button', 'Delete', 'secondary');
    remove.setAttribute('aria-label', 'Delete receipt from ' + receipt.merchant);
    remove.addEventListener('click', () => confirmReceiptDeletion(receipt, remove));
    const photoLabel = receipt.hasImage ? 'View photo' : 'Add photo';
    const photo = element('button', photoLabel, 'secondary');
    photo.setAttribute('aria-label', photoLabel + ' for ' + receipt.merchant);
    photo.dataset.receiptPhoto = receipt.id;
    photo.addEventListener('click', () => openPhotoDialog(receipt));
    actions.append(element('strong', money.format(receipt.totalCents / 100), 'amount'), edit, photo, remove);
    row.append(detail, actions);
    return row;
  }));
}

function applyReceiptFilters() {
  const version = workspaceVersion;
  receiptQuery = new URLSearchParams(new FormData(receiptFilters));
  showStatus();
  refreshReceipts(version).catch(error => handleWorkspaceError(error, version));
}

receiptFilters.addEventListener('submit', event => {
  event.preventDefault();
  applyReceiptFilters();
});
document.querySelector('#receipt-clear-filters').addEventListener('click', () => {
  receiptFilters.reset();
  applyReceiptFilters();
});

async function mutateReceipt(path, options, reset, message) {
  const version = workspaceVersion;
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
receiptForm.addEventListener('submit', event => {
  event.preventDefault();
  if (receiptSave.disabled) return;
  const id = receiptId;
  const data = Object.fromEntries(new FormData(receiptForm));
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
const photoScanStatus = document.querySelector('#photo-scan-status');
const photoScanResult = document.querySelector('#photo-scan-result');
const photoScanText = document.querySelector('#photo-scan-text');
const photoTypes = new Set(['image/jpeg', 'image/png']);
let photoReceipt = null;
let photoRevision = 0;

function photoPath(receipt) {
  return '/receipts/' + receipt.id + '/image';
}

function showPhotoStatus(message = '', error = false) {
  photoStatus.textContent = message;
  photoStatus.hidden = !message;
  photoStatus.classList.toggle('error', error);
}

function setPhotoBusy(busy) {
  for (const control of [photoClose, photoSave, photoRemove, photoForm.elements.image, photoScanStart]) {
    control.disabled = busy;
  }
}

function renderPhoto() {
  const hasPhoto = Boolean(photoReceipt?.hasImage);
  photoPreview.hidden = !hasPhoto;
  photoRemove.hidden = !hasPhoto;
  photoScan.hidden = !hasPhoto;
  photoScanText.value = '';
  photoScanResult.hidden = true;
  photoScanStatus.hidden = true;
  photoScanStatus.textContent = '';
  photoScanStatus.classList.remove('error');
  photoSave.textContent = hasPhoto ? 'Replace photo' : 'Upload photo';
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
  showPhotoStatus('Could not display this photo. Try replacing it with a JPEG or PNG.', true);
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
  photoScanText.value = '';
  photoScanResult.hidden = true;
  photoScanStatus.hidden = false;
  photoScanStatus.classList.remove('error');
  photoScanStatus.textContent = 'Reading the photo…';
  try {
    const { text } = await api('/receipts/' + receipt.id + '/scan', { method: 'POST' });
    if (version !== workspaceVersion || photoReceipt !== receipt) return;
    photoScanText.value = text;
    photoScanResult.hidden = !text;
    photoScanStatus.textContent = text
      ? 'Text recognized. Check it against the photo before using it.'
      : 'No text found. Try a sharper photo with good lighting.';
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

const monthForm = document.querySelector('#month-form');
const summaryView = document.querySelector('#summary');
let reportMonth;
let summaryLoad = 0;

function resetSummary() {
  reportMonth = localDate().slice(0, 7);
  monthForm.elements.month.value = reportMonth;
  summaryView.replaceChildren();
}

async function refreshSummary(version) {
  if (version !== workspaceVersion) return;
  const load = ++summaryLoad;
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
  const stats = element('div', null, 'grid');
  const figures = [
    ['Total spent', money.format(totalCents / 100)],
    ['Receipts', receiptCount],
    ['Top category', groups[0]?.name ?? '—'],
  ];
  for (const [label, value] of figures) {
    const card = element('div', null, 'panel');
    card.append(element('div', label, 'muted'), element('p', value, 'stat amount'));
    stats.append(card);
  }

  const chart = element('div', null, 'panel');
  chart.append(element('h3', 'Spending by category'));
  if (!groups.length) {
    chart.append(element('p', 'No receipts for this month.', 'empty'));
  } else {
    const bars = element('ul', null, 'bar-chart');
    for (const group of groups) {
      const item = element('li');
      const label = element('div', null, 'row');
      label.append(element('strong', group.name, 'category-name'),
        element('span', money.format(group.totalCents / 100), 'amount'));
      const track = element('div', null, 'track');
      track.setAttribute('aria-hidden', 'true');
      const bar = element('span');
      bar.style.width = (group.totalCents / totalCents * 100) + '%';
      bar.style.backgroundColor = group.color;
      track.append(bar);
      item.append(label, track);
      bars.append(item);
    }
    chart.append(bars);
  }
  summaryView.replaceChildren(stats, chart);
}

monthForm.addEventListener('submit', event => {
  event.preventDefault();
  const version = workspaceVersion;
  reportMonth = monthForm.elements.month.value;
  showStatus();
  refreshSummary(version).catch(error => handleWorkspaceError(error, version));
});

try {
  const { user } = await api('/auth/me');
  enterWorkspace(user);
} catch (error) {
  renderAccount(null);
  if (error.status !== 401) showStatus(error.message, true);
}
