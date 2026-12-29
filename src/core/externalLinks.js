export function externalAnchor(url) {
  const node = document.createElement('a');
  node.href = url;
  node.target = '_blank';
  node.rel = 'noopener noreferrer';
  return node;
}

export function socialLink({ label, url }) {
  const node = externalAnchor(url);
  node.className = 'scene-social';
  node.title = label;
  node.setAttribute('aria-label', label);
  node.style.setProperty('--icon', `url("/icons/${label.toLowerCase()}.svg")`);
  return node;
}
