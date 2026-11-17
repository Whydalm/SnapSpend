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
