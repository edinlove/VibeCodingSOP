// 共享格式解析器适配层（C1：js/parser.js 保持 UMD，Node/浏览器与 CommonJS 共用；D1 起页面通过本模块访问）
// js/parser.js 以经典脚本 <script src="js/parser.js"> 在模块脚本之前加载，挂到 globalThis.VCSOPParser。
const P = (typeof globalThis !== 'undefined' && globalThis.VCSOPParser) ? globalThis.VCSOPParser : null;

export const VCSOPParser = P;

export function requireParser() {
  if (!P) throw new Error('js/parser.js 未加载：请确认页面在模块脚本之前引入了 js/parser.js');
  return P;
}
