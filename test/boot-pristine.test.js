// 2026-12-27 第 5 批 P1：启动默认树（未打开任何文件时的 Paulo）未编辑前不算“未保存”，
// 不写自动暂存、刷新不弹 beforeunload 离开确认；打开/新建文件后恢复原有行为。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('P1 state.js 声明默认树快照字段', () => {
  const s = read('src/pages/main/state.js');
  assert.match(s, /S\.bootDefaultTree\s*=\s*false;/);
  assert.match(s, /S\.bootDefaultSnapshot\s*=\s*null;/);
});

test('P1 init.js boot() 在 fullRender() 后记录首屏快照', () => {
  const s = read('src/pages/main/init.js');
  const i = s.indexOf('fullRender();');
  const j = s.indexOf('S.bootDefaultTree = true;');
  const k = s.indexOf('S.bootDefaultSnapshot = JSON.stringify(S.data);');
  assert.ok(i > 0 && j > i && k > j, '快照须在首屏渲染后同步记录（早于 300ms 自动暂存定时器）');
  assert.ok(s.indexOf('initCanvas()') > k);
});

test('P1 tree.js doAutoTempSave() 默认树未编辑时直接返回', () => {
  const s = read('src/pages/main/tree.js');
  const fn = s.slice(s.indexOf('function doAutoTempSave()'), s.indexOf('function doAutoTempSave()') + 400);
  assert.match(fn, /if \(S\.bootDefaultTree && S\.bootDefaultSnapshot !== null && S\.data && JSON\.stringify\(S\.data\) === S\.bootDefaultSnapshot\) return;/);
  assert.ok(fn.indexOf('bootDefaultSnapshot') < fn.indexOf("S.currentFileName = S.data.title"), '判断须在设置 currentFileName 之前');
});

test('P1 files.js：hasUnsavedChanges 识别 pristine 默认树；loadTodoFile 退出默认树模式', () => {
  const s = read('src/pages/main/files.js');
  const hu = s.slice(s.indexOf('function hasUnsavedChanges()'), s.indexOf('function hasFormatErrors()'));
  assert.match(hu, /if \(S\.bootDefaultTree && S\.bootDefaultSnapshot !== null && getDataSnapshot\(\) === S\.bootDefaultSnapshot\) return false;/);
  const lt = s.slice(s.indexOf('function loadTodoFile('), s.indexOf('function getDataSnapshot()'));
  assert.match(lt, /S\.bootDefaultTree = false;[^\n]*\n\s*S\.currentFileName = fname;/);
});

test('P1 行为：快照一致→未保存=false；编辑后→true；打开文件后恢复暂存判断', () => {
  const state = { S: { bootDefaultTree: false, bootDefaultSnapshot: null, currentFileName: 'Paulo.md', lastSavedDataSnapshot: null, data: { id: 'a', title: 'Paulo', children: [] } } };
  const ctx = {
    S: state.S,
    localStorage: { length: 0, key() { return null; } },
    tempNodePrefix: (f) => 'vcsop.temp.node.' + f + '.',
    console: { warn() {} },
  };
  const code = `
function getDataSnapshot() { if (!S.data) return ''; return JSON.stringify(S.data); }
${read('src/pages/main/files.js').match(/function hasUnsavedChanges\(\)[\s\S]*?\n\t  \}/)[0]}
`;
  vm.runInNewContext(code, ctx);
  const has = ctx.hasUnsavedChanges;
  assert.strictEqual(has(), false, '无数据');
  state.S.bootDefaultTree = true; state.S.bootDefaultSnapshot = getSnap(state.S);
  assert.strictEqual(has(), false, '默认树未编辑');
  state.S.data.children.push({ id: 'b' });
  ctx.localStorage = { length: 1, key: () => 'vcsop.temp.node.Paulo.md.x' };
  assert.strictEqual(has(), true, '默认树已编辑');
  state.S.data.children.pop();
  state.S.currentFileName = 'Paulo.md'; state.S.bootDefaultTree = false; state.S.lastSavedDataSnapshot = getSnap(state.S);
  ctx.localStorage = { length: 1, key: () => 'vcsop.temp.node.Paulo.md.x' };
  assert.strictEqual(has(), true, '打开文件后旧规则：存在暂存即未保存');
  function getSnap(S) { return JSON.stringify(S.data); }
});
