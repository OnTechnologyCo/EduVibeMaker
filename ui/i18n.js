(function () {
  'use strict';
  const dictionary = window.ArcadeTranslations || {};
  const key = 'arcade_ui_language';
  const valid = value => value === 'en' || value === 'ko';
  const cookie = () => { try { return document.cookie.split(';').map(s => s.trim()).find(s => s.startsWith(key + '='))?.slice(key.length + 1); } catch { return null; } };
  let saved; try { saved = localStorage.getItem(key); } catch {}
  const requested = new URL(location.href).searchParams.get('lang');
  let language = [requested, cookie(), saved, 'ko'].find(valid);
  const originals = new WeakMap(), attributes = new WeakMap();
  const phrases = Object.keys(dictionary).filter(s => s.length >= 2 && /[가-힣]/.test(s)).sort((a, b) => b.length - a.length);
  let applying = false, scheduled = false, picker, pickerLabel, pickerHome;
  const cache = new Map();
  const excluded = 'script,style,textarea,pre,code,[contenteditable],[data-i18n-skip]';
  function text(value) {
    const source = String(value ?? '');
    if (language !== 'en' || !/[가-힣]/.test(source)) return source;
    if (cache.has(source)) return cache.get(source);
    if (Object.prototype.hasOwnProperty.call(dictionary, source)) return dictionary[source];
    const trimmed = source.trim();
    if (Object.prototype.hasOwnProperty.call(dictionary, trimmed)) return source.replace(trimmed, dictionary[trimmed]);
    // Only product-owned UI uses this resolver; editable/user content is excluded.
    let translated = '', index = 0;
    while (index < source.length) {
      let found = false;
      if (/[가-힣]/.test(source[index])) {
        for (const phrase of phrases) {
          if (source.startsWith(phrase, index)) {
            translated += dictionary[phrase]; index += phrase.length; found = true; break;
          }
        }
      }
      if (!found) translated += source[index++];
    }
    translated = translated.replace(/(\d[\d,.]*)\s*원(?=\s|[·(\n]|$)/g, '$1 KRW')
      .replace(/(\d[\d,.]*)\s*초/g, '$1 s').replace(/(\d[\d,.]*)\s*분/g, '$1 min')
      .replace(/(\d+)\s*시간/g, '$1 h').replace(/(\d+)\s*개/g, '$1 items').replace(/(\d+)\s*패/g, '$1 tiles')
      .replace(/(\d+)\s*회/g, '$1 times').replace(/(\d+)\s*곳/g, '$1 locations');
    if (cache.size > 2048) cache.clear();
    cache.set(source, translated); return translated;
  }
  function updateText(node) {
    if (!node.parentElement || node.parentElement.closest(excluded)) return;
    let record = originals.get(node);
    if (!record || node.nodeValue !== record.last) record = { source: node.nodeValue, last: node.nodeValue };
    const translated = text(record.source); record.last = translated; originals.set(node, record);
    if (node.nodeValue !== translated) node.nodeValue = translated;
  }
  function updateAttribute(element, name) {
    if (element.closest('[data-i18n-skip]')) return;
    const current = element.getAttribute(name); if (current === null) return;
    let values = attributes.get(element); if (!values) { values = {}; attributes.set(element, values); }
    if (!values[name] || current !== values[name].last) values[name] = { source: current, last: current };
    const translated = text(values[name].source); values[name].last = translated;
    if (current !== translated) element.setAttribute(name, translated);
  }
  function apply(root = document.body) {
    if (!root || applying) return;
    applying = true;
    try {
      if (pickerLabel) {
        const dialog = document.querySelector('dialog[open]');
        const host = dialog ? dialog.querySelector('.dialog-head') || dialog : pickerHome;
        pickerLabel.classList.toggle('arcade-dialog-language', !!dialog);
        if (host && pickerLabel.parentElement !== host) host.append(pickerLabel);
      }
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) updateText(walker.currentNode);
      for (const element of [root, ...root.querySelectorAll('[title],[aria-label],[placeholder],[alt]')]) {
        for (const name of ['title', 'aria-label', 'placeholder', 'alt']) updateAttribute(element, name);
      }
      document.documentElement.lang = language;
      const title = document.querySelector('title'); if (title?.firstChild) updateText(title.firstChild);
      if (picker) picker.value = language;
    } finally { applying = false; }
  }
  function remember() {
    try { localStorage.setItem(key, language); } catch {}
    try { document.cookie = key + '=' + language + '; Path=/; Max-Age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); } catch {}
  }
  function setLanguage(next) {
    if (!valid(next)) next = 'ko';
    language = next; cache.clear(); remember(); apply();
    try { const url = new URL(location.href); url.searchParams.set('lang', language); history.replaceState(history.state, '', url.href); } catch {}
    window.dispatchEvent(new CustomEvent('arcade-language-change', { detail: { language } }));
  }
  function localizedUrl(url) {
    try {
      const target = new URL(url, location.href);
      if (!['http:', 'https:', 'file:'].includes(target.protocol)) return url;
      target.searchParams.set('lang', language); return target.href;
    } catch { return url; }
  }
  // Same-host site ports use an explicit language query, without sharing auth data.
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]'); if (!link) return;
    const target = new URL(link.href, location.href);
    if (target.hostname === location.hostname && /^(\/|\/admin\/?|\/account\/?|\/manual)$/.test(target.pathname)) link.href = localizedUrl(link.href);
  }, true);
  function ready() {
    remember();
    if (!document.body.hasAttribute('data-i18n-no-picker')) {
      const label = document.createElement('label'); label.className = 'arcade-language'; label.dataset.i18nSkip = ''; pickerLabel = label;
      const caption = document.createElement('span'); caption.textContent = 'Language / 언어';
      picker = document.createElement('select'); picker.setAttribute('aria-label', 'Language / 언어');
      for (const [value, name] of [['ko', '한국어'], ['en', 'English']]) { const option = document.createElement('option'); option.value = value; option.textContent = name; picker.append(option); }
      picker.value = language; picker.addEventListener('change', () => setLanguage(picker.value));
      label.append(caption, picker);
      const auth = document.getElementById('authView');
      const host = auth ? document.body : document.querySelector('header nav') || document.querySelector('header') || document.body;
      if (auth) label.classList.add('arcade-auth-language');
      pickerHome = host; host.append(label);
    }
    apply();
    const observer = new MutationObserver(() => {
      if (scheduled) return; scheduled = true;
      queueMicrotask(() => { scheduled = false; observer.disconnect(); apply(); observe(); });
    });
    const observe = () => observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'aria-label', 'placeholder', 'alt', 'open'] });
    observe();
  }
  // Canvas game labels follow the same preference; game state and saves are untouched.
  for (const method of ['fillText', 'strokeText']) {
    const original = CanvasRenderingContext2D.prototype[method];
    CanvasRenderingContext2D.prototype[method] = function (value, ...args) { return original.call(this, text(value), ...args); };
  }
  for (const method of ['alert', 'confirm', 'prompt']) {
    const original = window[method].bind(window);
    window[method] = (message, ...args) => original(text(message), ...args);
  }
  window.addEventListener('storage', event => { if (event.key === key && valid(event.newValue) && event.newValue !== language) setLanguage(event.newValue); });
  window.I18n = Object.freeze({ text, apply, setLanguage, language: () => language, url: localizedUrl });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true }); else ready();
}());
