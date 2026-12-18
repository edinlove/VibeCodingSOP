// 轻量状态容器（D1 基础件；D3 起供其他页面使用，主页面目前仍使用 state.js 的 S）
export function createStore(initial) {
  let state = Object.assign({}, initial);
  const subs = new Set();
  return {
    get() { return state; },
    set(patch) {
      state = Object.assign({}, state, patch);
      subs.forEach(function (fn) { try { fn(state); } catch (e) { console.error(e); } });
    },
    subscribe(fn) {
      subs.add(fn);
      return function () { subs.delete(fn); };
    },
  };
}
