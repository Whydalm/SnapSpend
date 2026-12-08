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

const workspaceLinks = [...document.querySelectorAll('#navigation a')];
const workspaceScreens = new Map([...document.querySelectorAll('#workspace [data-screen]')]
  .map(screen => ['#' + screen.dataset.screen, screen]));
let signedIn = false;

function renderWorkspaceScreen(focus = false) {
  const route = workspaceScreens.has(location.hash) ? location.hash : '#overview';
  for (const [hash, screen] of workspaceScreens) screen.hidden = hash !== route;
  for (const link of workspaceLinks) {
    if (link.hash === route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
  if (focus) workspaceScreens.get(route).querySelector('h1').focus({ preventScroll: true });
}

function renderAccount(user, focus = false) {
  signedIn = Boolean(user);
  document.body.classList.toggle('auth-page', !signedIn);
  document.querySelector('#auth-navigation').hidden = signedIn;
  document.querySelector('#account').hidden = Boolean(user);
  for (const id of ['workspace', 'navigation', 'logout']) {
    document.getElementById(id).hidden = !user;
  }
  if (signedIn) {
    if (location.hash === '#sign-in' || location.hash === '#sign-up') {
      history.replaceState(null, '', '#overview');
    }
    renderWorkspaceScreen(focus);
  } else renderAuthMode();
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
    try {
      const data = Object.fromEntries(new FormData(form));
      const { user } = await api('/auth/' + action, { method: 'POST', data });
      for (const accountForm of accountForms.values()) accountForm.reset();
      enterWorkspace(user, true);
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
  fillCategoryOptions(receiptForm.elements.categoryId, 'Category (optional)', categories);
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

function enterWorkspace(user, focus = false) {
  const version = ++workspaceVersion;
  resetReceiptWorkspace();
  resetSummary();
  renderAccount(user, focus);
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
const purchaseDateInput = receiptForm.elements.purchaseDate;
const receiptTitle = document.querySelector('#receipt-form-title');
const receiptSave = document.querySelector('#receipt-save');
const receiptCancel = document.querySelector('#receipt-cancel');
const receiptFilters = document.querySelector('#receipt-filters');
const receiptList = document.querySelector('#receipt-list');
const receiptDeleteDialog = document.querySelector('#receipt-delete');
const receiptDeleteDetails = document.querySelector('#receipt-delete-details');
const receiptReviewNote = document.querySelector('#receipt-review-note');
const receiptReviewSource = document.querySelector('#receipt-review-source');
const receiptReviewText = document.querySelector('#receipt-review-text');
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

function updatePurchaseDateLimit() {
  purchaseDateInput.max = localDate();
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
  receiptQuery = new URLSearchParams();
  fillCategoryOptions(receiptForm.elements.categoryId, 'Category (optional)', []);
  fillCategoryOptions(receiptFilters.elements.category, 'All categories', []);
  receiptList.replaceChildren();
  pendingDeletion = null;
  if (receiptDeleteDialog.open) receiptDeleteDialog.close();
  resetPhotoDialog();
  if (photoDialog.open) photoDialog.close();
}

function showReceiptReview(scan) {
  receiptReviewNote.hidden = !scan;
  receiptReviewSource.hidden = !scan;
  receiptReviewSource.open = false;
  receiptReviewText.textContent = scan?.text ?? '';
}

function editReceipt(receipt, scan) {
  if (receiptSave.disabled) return;
  receiptId = receipt.id;
  const fields = receiptForm.elements;
  fields.merchant.value = scan?.fields.merchant ?? receipt.merchant;
  updatePurchaseDateLimit();
  const suggestedDate = scan?.fields.purchaseDate;
  purchaseDateInput.value = suggestedDate && suggestedDate <= purchaseDateInput.max ? suggestedDate : receipt.purchaseDate;
  fields.amount.value = scan?.fields.amount ?? (receipt.totalCents / 100).toFixed(2);
  fields.categoryId.value = receipt.categoryId ?? '';
  receiptTitle.textContent = scan ? 'Review scanned receipt' : 'Edit receipt';
  showReceiptReview(scan);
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
    edit.addEventListener('click', () => editReceipt(receipt));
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
purchaseDateInput.addEventListener('focus', updatePurchaseDateLimit);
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
    const { text, fields } = await api('/receipts/' + receipt.id + '/scan', { method: 'POST' });
    if (version !== workspaceVersion || photoReceipt !== receipt) return;
    if (fields && Object.values(fields).some(Boolean)) {
      photoScanDraft = { text, fields };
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
const reportMonthInput = document.querySelector('#report-month');
const summaryView = document.querySelector('#summary');
const percent = new Intl.NumberFormat('en-CA', { style: 'percent', maximumFractionDigits: 1 });
let reportMonth;
let summaryLoad = 0;
let monthSwipe = null;

function currentReportMonth() {
  return localDate().slice(0, 7);
}

function resetSummary() {
  reportMonth = currentReportMonth();
  reportMonthInput.max = reportMonth;
  reportMonthInput.value = reportMonth;
  monthSwipe = null;
  summaryView.replaceChildren();
}

function categoryChart(groups, totalCents) {
  const chart = element('div', null, 'panel');
  chart.append(element('h3', 'Spending by category'));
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
  chart.append(layout);
  return chart;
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

  summaryView.replaceChildren(stats, categoryChart(groups, totalCents));
}

function selectReportMonth(month) {
  const current = currentReportMonth();
  reportMonthInput.max = current;
  if (!/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(month) || month > current) {
    reportMonthInput.value = reportMonth;
    return;
  }
  if (month === reportMonth) return;
  reportMonth = month;
  reportMonthInput.value = month;
  const version = workspaceVersion;
  showStatus();
  refreshSummary(version).catch(error => handleWorkspaceError(error, version));
}

reportMonthInput.addEventListener('focus', () => {
  reportMonthInput.max = currentReportMonth();
});
reportMonthInput.addEventListener('change', () => selectReportMonth(reportMonthInput.value));

overview.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'touch') return;
  monthSwipe = event.isPrimary && !event.target.closest('label')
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
