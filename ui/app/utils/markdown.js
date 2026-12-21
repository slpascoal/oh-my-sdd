import { marked } from 'marked';
import DOMPurify from 'isomorphic-dompurify';

let hooksInstalled = false;

function installHooks() {
  if (hooksInstalled) return;
  hooksInstalled = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'IMG') {
      const src = node.getAttribute('src') || '';
      if (!/^(?:\/(?!\/)|data:image\/)/i.test(src)) node.removeAttribute('src');
    }
  });
}

export function renderMarkdown(source) {
  installHooks();
  const rendered = marked.parse(source ?? '', { async: false });
  return DOMPurify.sanitize(rendered);
}
