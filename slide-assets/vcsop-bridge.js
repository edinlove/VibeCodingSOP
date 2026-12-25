/* 2026-12-25 VCSOP 阶段 C（Slide）：字段修改持久化桥接。
 * pkuppt 的 runtime.js / deck-stage.js 把“字段修改”存在 localStorage 键 'fxt-ppt-deck-edits:<pathname>'。
 * 本脚本在 runtime.js 之前执行：对这些键拦截 localStorage 的读/写/删，
 *   - 读取：返回服务端交付物 data/edits.json 中的记录（打开即恢复，任何浏览器一致）；
 *   - 写入/删除：同时写本地（离线兜底）并 POST /api/slide/edits，保存到 <数据目录>/vcsop/slides/<id>/data/edits.json。
 * 脱离 VCSOP 服务（双击 index.html）时 window.__VCSOP_SLIDE 不存在 → 完全不做拦截，保持 pkuppt 原行为。
 */
(function () {
  'use strict';
  var cfg = window.__VCSOP_SLIDE;
  if (!cfg || !cfg.id || !window.localStorage || !window.Storage || !window.Storage.prototype) return;
  var PREFIX = 'fxt-ppt-deck-edits:';
  var proto = window.Storage.prototype;
  var orig = { get: proto.getItem, set: proto.setItem, remove: proto.removeItem };
  var state = Array.isArray(cfg.edits) ? cfg.edits.slice(0, 2000) : [];
  var timer = null, pending = null;
  function send(action, ops) {
    pending = { action: action, ops: ops };
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () {
      var body = pending; pending = null; timer = null;
      try {
        fetch(cfg.editsUrl || '/api/slide/edits', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'x-vcsop-slide': String(cfg.id) },
          body: JSON.stringify({ id: cfg.id, action: body.action, ops: body.ops, pathname: location.pathname })
        }).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }).then(function (res) {
          window.__VCSOP_SLIDE_SAVED = { ok: true, count: res && res.count, at: Date.now() };
        }).catch(function (e) {
          window.__VCSOP_SLIDE_SAVED = { ok: false, error: String(e && e.message || e), at: Date.now() };
          console.warn('[vcsop] 字段修改保存失败（已保留在浏览器）：', e);
        });
      } catch (e) {
        console.warn('[vcsop] 字段修改保存失败：', e);
      }
    }, 250);
  }
  function isOurs(key) { return typeof key === 'string' && key.indexOf(PREFIX) === 0; }
  proto.getItem = function (key) {
    if (isOurs(key)) return state.length ? JSON.stringify(state) : null;
    return orig.get.call(this, key);
  };
  proto.setItem = function (key, value) {
    if (isOurs(key)) {
      var arr = [];
      try { arr = JSON.parse(String(value)); } catch (e) { arr = []; }
      state = Array.isArray(arr) ? arr.slice(0, 2000) : [];
      try { orig.set.call(this, key, value); } catch (e) { /* 本地兜底失败不影响服务端保存 */ }
      send('set', state);
      return;
    }
    return orig.set.call(this, key, value);
  };
  proto.removeItem = function (key) {
    if (isOurs(key)) {
      state = [];
      try { orig.remove.call(this, key); } catch (e) {}
      send('clear', []);
      return;
    }
    return orig.remove.call(this, key);
  };
})();
