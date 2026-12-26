// 共享格式解析器适配层（C1：js/parser.js 保持 UMD，Node/浏览器与 CommonJS 共用；D1 起页面通过本模块访问）
// js/parser.js 以经典脚本 <script src="js/parser.js" defer> 加载，挂到 globalThis.VCSOPParser。
// 2026-12-27 首屏卡顿排查：改为“用时再取”。
//   源码模式：defer 的经典脚本按文档顺序先于模块入口执行；dist（Vite）会把模块入口提到 <head>，
//   模块会先于 body 末尾 defer 的 parser.js 执行——原来在模块顶层捕获 globalThis.VCSOPParser 会拿到 null。
//   现在顶层只创建 Proxy，第一次访问 VCSOPParser.xxx（都在函数里，用户操作或页面初始化之后）时才读取全局对象，
//   两种模式的加载顺序都能正常工作；Node 测试里先设置 globalThis.VCSOPParser 再引用同样有效。
const MISSING_MSG = 'js/parser.js 未加载：请确认页面在模块脚本之前引入了 js/parser.js';

function resolveParser() {
  const g = typeof globalThis !== 'undefined' ? globalThis.VCSOPParser : undefined;
  return g || null;
}

// js/parser.js 的工厂返回值本身是可调用函数（VCSOPParser('标题') = createDocument），
// 所以 Proxy 目标是函数，并转发 apply / construct（主页面 index.js 初始化时直接调用 VCSOPParser('Paulo')）。
export const VCSOPParser = new Proxy(function vcsopParserProxy() {}, {
  apply(_t, thisArg, args) {
    const p = resolveParser();
    if (!p) throw new Error(MISSING_MSG);
    return p.apply(thisArg, args);
  },
  construct(_t, args) {
    const p = resolveParser();
    if (!p) throw new Error(MISSING_MSG);
    return Reflect.construct(p, args);
  },
  get(_t, key) {
    const p = resolveParser();
    if (!p) throw new Error(MISSING_MSG);
    const v = p[key];
    return typeof v === 'function' ? v.bind(p) : v;
  },
  set(_t, key, value) {
    const p = resolveParser();
    if (!p) throw new Error(MISSING_MSG);
    p[key] = value;
    return true;
  },
  has(_t, key) { const p = resolveParser(); return !!p && key in p; },
  deleteProperty(_t, key) { const p = resolveParser(); if (!p) return false; delete p[key]; return true; },
  ownKeys() { const p = resolveParser(); return p ? Reflect.ownKeys(p) : []; },
  getOwnPropertyDescriptor(_t, key) {
    const p = resolveParser();
    const d = p ? Reflect.getOwnPropertyDescriptor(p, key) : undefined;
    // Proxy 不变量：描述符必须是 configurable，才能报告不在目标对象上的属性
    return d ? Object.assign({}, d, { configurable: true }) : undefined;
  },
});

export function requireParser() {
  const p = resolveParser();
  if (!p) throw new Error(MISSING_MSG);
  return p;
}
