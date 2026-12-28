// 2026-12-28 第18批：交付物页内预览。复用各模板自带的 deck-stage / slides.json，
// 缩略图用 _snthumb=1 禁用模板自带 rail，再嵌入本页左侧轨道；只读、不调用模型。
import { $, esc } from './state.js';

let current = null;
let io = null;
const frameTimers = new Map();

function pageUrl(url, n) {
  const u = new URL(url, location.origin);
  u.searchParams.set('_snthumb', '1');
  u.hash = String(n);
  return u.pathname + u.search + u.hash;
}
const PREVIEW_ONLY_CSS = '.pdf-export-btn,.edit-panel-toggle-btn,.edit-panel,.nav-arrows{display:none!important}';
function decorateFrame(f, d, stage) {
  let style = d.getElementById('vcsop-slide-preview-only');
  if (!style) {
    style = d.createElement('style');
    style.id = 'vcsop-slide-preview-only';
    (d.head || d.documentElement).appendChild(style);
  }
  style.textContent = PREVIEW_ONLY_CSS + (f.classList.contains('sl-preview-thumb-frame') ? '.chapter-nav,.cover-footer{display:none!important}' : '');
  if (stage.shadowRoot) {
    let shadowStyle = stage.shadowRoot.getElementById('vcsop-slide-preview-only');
    if (!shadowStyle) {
      shadowStyle = d.createElement('style');
      shadowStyle.id = 'vcsop-slide-preview-only';
      shadowStyle.textContent = '[hidden]{display:none!important}';
      stage.shadowRoot.appendChild(shadowStyle);
    }
    stage.shadowRoot.querySelectorAll('.overlay,.rail,.ctxmenu').forEach(el => { el.hidden = true; });
  }
}
// hash 只供模板初始定位；PKU deck-stage 异步载入 slides.json 后还需 goTo。
function navigateFrame(f, index) {
  if (!f || !f.isConnected) return;
  const d = f.contentDocument;
  const stage = d && d.querySelector('deck-stage');
  if (!stage || typeof stage.goTo !== 'function' || stage.length <= 1) {
    const tries = (f._vcsopNavTries || 0) + 1;
    f._vcsopNavTries = tries;
    if (tries <= 400) frameTimers.set(f, setTimeout(() => navigateFrame(f, index), 150));
    return;
  }
  decorateFrame(f, d, stage);
  if (stage.index !== index) {
    stage.goTo(index);
    const tries = (f._vcsopNavTries || 0) + 1;
    f._vcsopNavTries = tries;
    if (tries <= 400) frameTimers.set(f, setTimeout(() => navigateFrame(f, index), 150));
  } else { frameTimers.delete(f); f._vcsopNavTries = 0; }
}
function loadFrame(f, n) {
  f._vcsopNavTries = 0;
  f.addEventListener('load', () => navigateFrame(f, Number(n) || 0), { once: true });
  f.src = f.dataset.src;
}
function frame(url, title, cls, n) {
  return '<iframe class="' + cls + '" data-src="' + esc(url) + '" data-page="' + n + '" title="' + esc(title) + '" sandbox="allow-scripts allow-same-origin" loading="lazy"></iframe>';
}
function sync() {
  if (!current) return;
  $('slPreviewPage').textContent = (current.index + 1) + ' / ' + current.total;
  $('slPreviewPrev').disabled = current.index <= 0;
  $('slPreviewNext').disabled = current.index >= current.total - 1;
  current.thumbs.forEach((el, i) => {
    el.classList.toggle('is-current', i === current.index);
    el.setAttribute('aria-current', i === current.index ? 'page' : 'false');
  });
  const cur = current.thumbs[current.index];
  if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function go(n) {
  if (!current || !current.total) return;
  current.index = Math.max(0, Math.min(current.total - 1, Number(n) || 0));
  const stage = current.frame.contentDocument && current.frame.contentDocument.querySelector('deck-stage');
  if (stage && typeof stage.goTo === 'function' && stage.length > 1) navigateFrame(current.frame, current.index);
  else loadFrame(current.frame, current.index);
  sync();
}
async function toggleFull() {
  const box = $('slPreviewModal');
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  else if (box.requestFullscreen) await box.requestFullscreen().catch(() => box.classList.add('is-fullscreen-fallback'));
  else box.classList.add('is-fullscreen-fallback');
}
export function openSlidePreview(url, title, total) {
  closeSlidePreview();
  current = { url: String(url || ''), title: String(title || 'Slide 交付物'), total: Math.max(1, Number(total) || 1), index: 0, frame: null, thumbs: [] };
  const thumbs = [];
  for (let i = 0; i < current.total; i++) thumbs.push('<button type="button" class="sl-preview-thumb" data-page="' + i + '" aria-label="第 ' + (i + 1) + ' 页" title="第 ' + (i + 1) + ' 页">' + frame(pageUrl(current.url, i), '第 ' + (i + 1) + ' 页缩略图', 'sl-preview-thumb-frame', i) + '<span>' + (i + 1) + '</span></button>');
  $('slPreviewThumbs').innerHTML = thumbs.join('');
  $('slPreviewMain').innerHTML = frame(pageUrl(current.url, 0), current.title + '（第 1 页）', 'sl-preview-main-frame', 0);
  $('slPreviewTitle').textContent = current.title;
  window.__vcsopSlidePreviewUrl = current.url;
  $('slPreviewModal').hidden = false;
  document.documentElement.classList.add('sl-preview-open');
  current.frame = $('slPreviewMain').querySelector('iframe');
  current.thumbs = Array.from(document.querySelectorAll('#slPreviewThumbs .sl-preview-thumb'));
  // 首屏先加载当前页与第 1 页缩略图，其余缩略图滚动到附近才加载；避免 18 页同时执行脚本。
  loadFrame(current.frame, 0);
  if (current.thumbs[0]) { const f = current.thumbs[0].querySelector('iframe'); loadFrame(f, 0); }
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(es => es.forEach(en => {
      if (!en.isIntersecting) return;
      const f = en.target.querySelector('iframe');
      if (f && !f.getAttribute('src')) loadFrame(f, Number(en.target.dataset.page) || 0);
      io.unobserve(en.target);
    }), { root: $('slPreviewThumbs'), rootMargin: '160px 0px' });
    current.thumbs.forEach(el => io.observe(el));
  } else current.thumbs.forEach(el => loadFrame(el.querySelector('iframe'), Number(el.dataset.page) || 0));
  sync();
  setTimeout(() => $('slPreviewClose').focus({ preventScroll: true }), 30);
}
export function closeSlidePreview() {
  if (io) { io.disconnect(); io = null; }
  for (const t of frameTimers.values()) clearTimeout(t);
  frameTimers.clear();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  $('slPreviewModal').hidden = true;
  $('slPreviewModal').classList.remove('is-fullscreen-fallback');
  $('slPreviewThumbs').replaceChildren();
  $('slPreviewMain').replaceChildren();
  document.documentElement.classList.remove('sl-preview-open');
  window.__vcsopSlidePreviewUrl = '';
  current = null;
}
export function isSlidePreviewOpen() { return !!current && !$('slPreviewModal').hidden; }
export function initSlidePreview() {
  const box = $('slPreviewModal');
  $('slPreviewClose').addEventListener('click', closeSlidePreview);
  $('slPreviewFull').addEventListener('click', toggleFull);
  $('slPreviewExternal').addEventListener('click', () => { if (current) window.open(current.url, '_blank', 'noopener'); });
  $('slPreviewPrev').addEventListener('click', () => go(current.index - 1));
  $('slPreviewNext').addEventListener('click', () => go(current.index + 1));
  $('slPreviewThumbs').addEventListener('click', e => {
    const b = e.target.closest('[data-page]');
    if (b) go(Number(b.dataset.page));
  });
  box.addEventListener('click', e => { if (e.target === box) closeSlidePreview(); });
  // 全屏还原也要同步按钮文案，浏览器 Esc 退出时不能留下“还原”状态。
  const syncFull = () => {
    const on = !!document.fullscreenElement || box.classList.contains('is-fullscreen-fallback');
    $('slPreviewFull').textContent = on ? '还原' : '全屏';
    $('slPreviewFull').setAttribute('aria-pressed', String(on));
    box.classList.toggle('is-fullscreen', !!document.fullscreenElement);
  };
  document.addEventListener('fullscreenchange', syncFull);
  document.addEventListener('keydown', e => {
    if (!isSlidePreviewOpen()) return;
    // 必须在 Slide 浮层 Esc 处理器之前截获，避免关闭预览时把整个 Slide 页也关掉。
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); if (document.fullscreenElement || box.classList.contains('is-fullscreen-fallback')) toggleFull(); else closeSlidePreview(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(current.index - 1); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(current.index + 1); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
    else if (e.key === 'End') { e.preventDefault(); go(current.total - 1); }
  }, true);
  window.addEventListener('message', e => {
    if (!current || !current.frame || e.origin !== location.origin || e.source !== current.frame.contentWindow) return;
    const d = e.data;
    if (d && Number.isInteger(d.slideIndexChanged)) { current.index = Math.max(0, Math.min(current.total - 1, d.slideIndexChanged)); sync(); }
    else if (d && d.type === 'slidechange' && Number.isInteger(d.index)) { current.index = Math.max(0, Math.min(current.total - 1, d.index)); sync(); }
  });
  syncFull();
}
