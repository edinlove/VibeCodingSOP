// 阶段 A 测试：npm test（实际命令 node --test test/server.test.js）
// 覆盖 A1（模板读写同一目录）、A3（原子写）、A4（毫秒备份/去重/按文件保留/恢复）、A5（改名净化、409）
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// 测试临时目录统一放在项目根目录 tmp/ 下（不写系统临时目录），after() 中自动清理
const TMPROOT = path.join(__dirname, '..', 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const WORK = fs.mkdtempSync(path.join(TMPROOT, 'a-'));
const TEMP_DIRS = [];
process.env.MD2MIND_WORK_DIR = WORK;
process.env.MD2MIND_LOG_LEVEL = 'silent';
// 2026-12-23：config.json 隔离到 tmp，避免并行测试文件互写项目根目录配置
process.env.MD2MIND_CONFIG_FILE = path.join(WORK, 'config.json');

const serverMod = require('../hosts/server.js');
const { _internal: I } = serverMod;
const { shouldEnableDebugLogging } = require('../hosts/debug-log-policy.js');

test('VS Code debugLog 仅在 Debug Extension Host 且显式开启时生效', () => {
  const development = 2;
  assert.strictEqual(shouldEnableDebugLogging(development, development, true), true);
  assert.strictEqual(shouldEnableDebugLogging(development, development, false), false);
  assert.strictEqual(shouldEnableDebugLogging(1, development, true), false);
  assert.strictEqual(shouldEnableDebugLogging(undefined, development, true), false);
  assert.strictEqual(shouldEnableDebugLogging(development, undefined, true), false);
});

const TODO = path.join(WORK, 'todos');
const BAK = path.join(WORK, 'backups', 'todos');
const LIBBAK = path.join(WORK, 'backups', 'library');
const LIB = path.join(WORK, 'library');
const TPL = path.join(LIB, 'general');
const HIST = path.join(WORK, 'historylog');
fs.mkdirSync(TPL, { recursive: true });

function tmpDir(name) {
  const d = path.join(TMPROOT, 'vcsop-' + name + '-' + Date.now() + '-' + Math.random().toString(16).slice(2));
  fs.mkdirSync(d, { recursive: true });
  TEMP_DIRS.push(d);
  return d;
}

// ---------- 纯函数 ----------

test('sanitizeName：非法字符、首尾点空格、保留名、空名、超长', () => {
  assert.strictEqual(I.sanitizeName('a/b:c*d?e"f<g>h|i\\j'), 'a-b-c-d-e-f-g-h-i-j');
  assert.strictEqual(I.sanitizeName('  ..hello..  '), 'hello');
  assert.strictEqual(I.sanitizeName('CON'), 'CON_');
  assert.strictEqual(I.sanitizeName('con.md'), 'con_.md');
  assert.strictEqual(I.sanitizeName('com7'), 'com7_');
  assert.ok(I.sanitizeName('').startsWith('untitled-'));
  const long = I.sanitizeName('x'.repeat(300));
  assert.ok(long.length <= 120, 'truncated to <=120, got ' + long.length);
});

test('toMdName：去掉扩展名再加 .md，大小写不敏感', () => {
  assert.strictEqual(I.toMdName('A.MD'), 'A.md');
  assert.strictEqual(I.toMdName('bad/name'), 'bad-name.md');
  assert.strictEqual(I.toMdName(123), null);
});

test('sanitizeFileName：只接受单层 .md，拒绝路径与非法字符', () => {
  assert.strictEqual(I.sanitizeFileName('ok.md'), 'ok.md');
  for (const bad of ['../x.md', 'a/b.md', 'a\\b.md', 'a:b.md', '.md', 'x.txt', '', null, 'a/b.md']) {
    assert.strictEqual(I.sanitizeFileName(bad), null, String(bad));
  }
});

test('resolveInside：越界与空值返回 null', () => {
  const base = path.join(tmpDir('base'));
  assert.ok(I.resolveInside(base, 'a.md'));
  assert.strictEqual(I.resolveInside(base, '../x.md'), null);
  assert.strictEqual(I.resolveInside(base, 'sub/../../x.md'), null);
  assert.strictEqual(I.resolveInside(base, ''), null);
  assert.strictEqual(I.resolveInside(base, path.join(base, 'a.md')), null);
});

test('writeAtomic：写入成功且不留临时文件；目标目录不存在时自动创建', () => {
  const d = tmpDir('atomic');
  const f = path.join(d, 'sub', 'a.md');
  I.writeAtomic(f, 'hello');
  assert.strictEqual(fs.readFileSync(f, 'utf8'), 'hello');
  I.writeAtomic(f, 'world');
  assert.strictEqual(fs.readFileSync(f, 'utf8'), 'world');
  const leftovers = fs.readdirSync(path.dirname(f)).filter(n => n.endsWith('.tmp'));
  assert.deepStrictEqual(leftovers, []);
});

test('readProjectConfig：读取 debugLog，容忍注释与坏 JSON（6C 诊断开关）', () => {
  const d = tmpDir('cfg');
  const f1 = path.join(d, 'config.json');
  fs.writeFileSync(f1, '{\n  "debugLog": true // 注释\n}\n');
  assert.deepStrictEqual(I.readProjectConfig(f1), { debugLog: true });
  const f2 = path.join(d, 'bad.json');
  fs.writeFileSync(f2, '{ not json');
  assert.deepStrictEqual(I.readProjectConfig(f2), {});
  assert.deepStrictEqual(I.readProjectConfig(path.join(d, 'missing.json')), {});
});

test('parseBackupName：新格式与旧版分钟级格式都能解析', () => {
  const n = I.parseBackupName('A.20261216-101112-123.bak');
  assert.strictEqual(n.base, 'A');
  const l = I.parseBackupName('A_2026-12-16-10-11.md');
  assert.strictEqual(l.base, 'A');
  assert.strictEqual(I.parseBackupName('random.md'), null);
  assert.match(I.backupStamp(new Date(2026, 11, 16, 10, 11, 12, 123)), /^20261216-101112-123$/);
});

test('createBackup：毫秒级命名；内容未变时跳过；按文件分组', () => {
  const d = tmpDir('bak');
  const todo = tmpDir('todo');
  const f = path.join(todo, 'A.md');
  fs.writeFileSync(f, 'v1');
  const b1 = I.createBackup(f, d);
  assert.ok(/^A\.\d{8}-\d{6}-\d{3}\.save\.bak$/.test(b1.backupFile), b1.backupFile);
  assert.strictEqual(I.parseBackupName(b1.backupFile).reason, 'save');
  const fr = path.join(todo, 'R.md');
  fs.writeFileSync(fr, 'r1');
  const br = I.createBackup(fr, d, 'template');
  assert.ok(/\.template\.bak$/.test(br.backupFile), br.backupFile);
  assert.strictEqual(I.parseBackupName(br.backupFile).reason, 'template');
  assert.strictEqual(I.parseBackupName('A.20261216-101112-123.bak').reason, '', '无原因后缀仍可解析');
  const b2 = I.createBackup(f, d);
  assert.strictEqual(b2.skipped, true);
  fs.writeFileSync(f, 'v2');
  const b3 = I.createBackup(f, d);
  assert.notStrictEqual(b3.backupFile, b1.backupFile);
  const list = I.listBackups('A', d);
  assert.strictEqual(list.length, 2);
  assert.strictEqual(I.listBackups('B', d).length, 0);
});

test('cleanupOldBackups：按文件保留 N 份，不影响其他文件', async () => {
  const d = tmpDir('clean');
  const todo = tmpDir('todo');
  const fa = path.join(todo, 'A.md');
  const fb = path.join(todo, 'B.md');
  for (let i = 0; i < 5; i++) {
    fs.writeFileSync(fa, 'A' + i);
    I.createBackup(fa, d);
    fs.writeFileSync(fb, 'B' + i);
    I.createBackup(fb, d);
  }
  I.cleanupOldBackups(2, d);
  assert.strictEqual(I.listBackups('A', d).length, 2);
  assert.strictEqual(I.listBackups('B', d).length, 2);
});

test('configureWorkDir：无需重载模块即可切换工作目录，空路径被拒绝', () => {
  const previous = I.getRuntimePaths().workDir;
  const first = tmpDir('configure-first');
  const second = tmpDir('configure-second');
  try {
    I.configureWorkDir(first);
    assert.strictEqual(I.getRuntimePaths().workDir, path.resolve(first));
    assert.strictEqual(I.getRuntimePaths().todoDir, path.join(path.resolve(first), 'todos'));
    assert.strictEqual(I.getRuntimePaths().libraryDir, path.join(path.resolve(first), 'library'));
    assert.strictEqual(I.getRuntimePaths().bakDir, path.join(path.resolve(first), 'backups', 'todos'));
    assert.strictEqual(I.getRuntimePaths().historyDir, path.join(path.resolve(first), 'historylog'));
    I.configureWorkDir(second);
    assert.strictEqual(I.getRuntimePaths().workDir, path.resolve(second));
    assert.throws(() => I.configureWorkDir(''), /工作目录无效/);
    assert.strictEqual(I.getRuntimePaths().workDir, path.resolve(second));
  } finally {
    I.configureWorkDir(previous);
  }
});

// ---------- HTTP 接口 ----------

let base;
before(async () => {
  fs.mkdirSync(TODO, { recursive: true });
  fs.mkdirSync(BAK, { recursive: true });
  fs.mkdirSync(TPL, { recursive: true });
  serverMod.startServer(0, undefined, { seed: false });
  await new Promise((resolve, reject) => {
    if (serverMod.server.listening) return resolve();
    serverMod.server.once('listening', resolve);
    serverMod.server.once('error', reject);
  });
  base = 'http://127.0.0.1:' + serverMod.server.address().port;
});
after(() => {
  try { serverMod.server.close(); } catch (_) {}
  // 清理测试临时目录：WORK 与 tmpDir() 创建的目录
  for (const d of [WORK].concat(TEMP_DIRS)) {
    try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {}
  }
});

async function post(url, body) {
  const r = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}

test('A3/A4：保存两次产生多份备份，列表倒序，恢复后内容回退', async () => {
  let r = await post('/api/todo/save', { file: 'A.md', content: 'v1' });
  assert.strictEqual(r.status, 200);
  r = await post('/api/todo/save', { file: 'A.md', content: 'v2' });
  assert.strictEqual(r.status, 200);
  assert.ok(r.json.backup && r.json.backup.backupFile, JSON.stringify(r.json));

  const lb = await (await fetch(base + '/api/todo/backups?file=A.md')).json();
  assert.ok(lb.backups.length >= 1);
  assert.strictEqual(fs.readFileSync(path.join(TODO, 'A.md'), 'utf8'), 'v2');

  const oldest = lb.backups[lb.backups.length - 1];
  r = await post('/api/todo/restore', { file: 'A.md', backup: oldest.name });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(fs.readFileSync(path.join(TODO, 'A.md'), 'utf8'), 'v1');
});

test('A4：restore 拒绝不属于该文件的备份与路径穿越', async () => {
  let r = await post('/api/todo/restore', { file: 'A.md', backup: '../A.md' });
  assert.strictEqual(r.status, 400);
  r = await post('/api/todo/restore', { file: 'A.md', backup: 'nope.bak' });
  assert.strictEqual(r.status, 404);
});

test('A5：重命名净化文件名；目标已存在返回 409', async () => {
  fs.writeFileSync(path.join(TODO, 'Keep.md'), 'keep');
  let r = await post('/api/todo/rename', { oldFile: 'A.md', newFile: 'Keep.md', content: 'x' });
  assert.strictEqual(r.status, 409);
  assert.strictEqual(fs.readFileSync(path.join(TODO, 'Keep.md'), 'utf8'), 'keep');
  assert.ok(fs.existsSync(path.join(TODO, 'A.md')));

  r = await post('/api/todo/rename', { oldFile: 'A.md', newFile: 'new:name?', content: 'renamed' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.newFile, 'new-name-.md');
  assert.ok(fs.existsSync(path.join(TODO, 'new-name-.md')));
  assert.ok(!fs.existsSync(path.join(TODO, 'A.md')));
});

test('A1：模板 POST 后 GET 能读到同一内容；路径穿越被拒绝', async () => {
  let r = await post('/api/prompt/template', { fileName: 'T.md', content: '# hi' });
  assert.strictEqual(r.status, 200);
  const g = await fetch(base + '/api/prompt/template/T.md');
  assert.strictEqual(g.status, 200);
  assert.strictEqual(await g.text(), '# hi');
  assert.strictEqual(fs.readFileSync(path.join(TPL, 'T.md'), 'utf8'), '# hi', '缺省 deckRole 存入 library/general/');

  const bad = await fetch(base + '/api/prompt/template/' + encodeURIComponent('../server.js'));
  assert.ok(bad.status >= 400 && bad.status < 500, 'status ' + bad.status);
});

test('2026-12-24：大于 64KB 的中文请求体跨 chunk 不被拆坏（不再出现 U+FFFD，导图 JSON body 与正文一致）', async () => {
  const P = require('../js/parser.js');
  // 3 字节字符重复 40000 次约 120KB，至少跨两个 64KB 网络块；边界必然落在字符中间
  const longBody = ('批判性评价必须有理由。\n'.repeat(9000)) + '判'.repeat(30000);
  const root = P.normalizeNodeV2({ id: '00000000-0000-4000-8000-00000000abcd', title: '大文件', body: longBody, journal: [], meta: {} }).node;
  const doc = P.serializeDocument(root);
  const r = await post('/api/todo/save', { file: 'LargeCJK.md', content: doc });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  const disk = fs.readFileSync(path.join(TODO, 'LargeCJK.md'), 'utf8');
  assert.strictEqual(disk, doc, '落盘内容与发送内容逐字一致');
  assert.ok(disk.indexOf('\uFFFD') === -1, '不含替换字符 U+FFFD');
  const parsed = P.parseDocument(disk);
  assert.deepStrictEqual(parsed.warnings, [], '重新解析无 body 不一致告警');
  assert.strictEqual(parsed.root.body, longBody);

  const tpl = '# 模板\n' + '规则：说明为什么。\n'.repeat(9000);
  const t = await post('/api/prompt/template', { fileName: 'BigCJK.md', content: tpl });
  assert.strictEqual(t.status, 200, JSON.stringify(t.json));
  const g = await fetch(base + '/api/prompt/template/BigCJK.md');
  assert.strictEqual(await g.text(), tpl, '模板内容逐字一致');
});

test('A1 回归：模板 GET 接受库中 file 字段的完整相对路径（Builder 不再写入 {"error":"Invalid file name"}）', async () => {
  await post('/api/prompt/template', { fileName: 'P.md', content: 'p-content' });
  for (const p of ['library/general/P.md', './library/general/P.md', 'P.md']) {
    const g = await fetch(base + '/api/prompt/template/' + encodeURIComponent(p));
    assert.strictEqual(g.status, 200, p);
    assert.strictEqual(await g.text(), 'p-content', p);
  }
  // 带前缀的路径穿越仍被拒绝
  const bad = await fetch(base + '/api/prompt/template/' + encodeURIComponent('library/general/../server.js'));
  assert.ok(bad.status >= 400 && bad.status < 500, 'status ' + bad.status);
});

test('P1：模板按 Deck 用途归位到 library/<角色目录>/，改名可跨目录', async () => {
  let r = await post('/api/prompt/template', { fileName: 'R-rule.md', content: 'rule', deckRole: 'rule' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.relPath, 'library/rules/R-rule.md');
  assert.ok(fs.existsSync(path.join(LIB, 'rules', 'R-rule.md')));
  r = await post('/api/prompt/template/rename', { oldFile: './library/rules/R-rule.md', newFile: 'R-main.md', deckRole: 'llmInstruction' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.relPath, 'library/llm-instructions/R-main.md');
  assert.ok(!fs.existsSync(path.join(LIB, 'rules', 'R-rule.md')));
  assert.strictEqual(fs.readFileSync(path.join(LIB, 'llm-instructions', 'R-main.md'), 'utf8'), 'rule');
  const g = await fetch(base + '/api/prompt/template/' + encodeURIComponent('./library/llm-instructions/R-main.md'));
  assert.strictEqual(await g.text(), 'rule');
  assert.ok(fs.readdirSync(LIBBAK).some(n => /^R-rule\..+\.rename\.bak$/.test(n)), '改名前备份到 backups/library/');
});

test('A1：模板重命名成功，目标已存在返回 409', async () => {
  fs.writeFileSync(path.join(TPL, 'R1.md'), 'one');
  fs.writeFileSync(path.join(TPL, 'R2.md'), 'two');
  let r = await post('/api/prompt/template/rename', { oldFile: 'R1.md', newFile: 'R2.md' });
  assert.strictEqual(r.status, 409);
  r = await post('/api/prompt/template/rename', { oldFile: 'R1.md', newFile: 'R3.md' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.ok(!fs.existsSync(path.join(TPL, 'R1.md')));
  assert.strictEqual(fs.readFileSync(path.join(TPL, 'R3.md'), 'utf8'), 'one');
});

test('save/read 拒绝非法文件名；files/tree 越界被拒绝', async () => {
  let r = await post('/api/todo/save', { file: '../x.md', content: 'x' });
  assert.strictEqual(r.status, 400);
  const t = await fetch(base + '/api/files/tree?path=' + encodeURIComponent('../..'));
  assert.strictEqual(t.status, 403);
});

test('L：Optimization 工作目录路径——默认 WORK_DIR；绝对/相对路径；非法路径 400；恢复默认', async (t) => {
  // 2026-12-23：设置页标题后显示版本号——/api/config 返回宿主版本（package.json / Obsidian manifest.json）
  {
    const vr = await fetch(base + '/api/config');
    const vj = await vr.json();
    assert.strictEqual(vr.status, 200);
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    assert.strictEqual(vj.version, pkg.version);
    assert.match(vj.version, /^\d+\.\d+\.\d+/);
  }
  const cfgPath = process.env.MD2MIND_CONFIG_FILE;
  const orig = fs.existsSync(cfgPath) ? fs.readFileSync(cfgPath, 'utf8') : null;
  t.after(() => { if (orig === null) { if (fs.existsSync(cfgPath)) fs.unlinkSync(cfgPath); } else fs.writeFileSync(cfgPath, orig); });
  let r = await fetch(base + '/api/config/optimization-tree');
  let j = await r.json();
  assert.strictEqual(r.status, 200);
  assert.strictEqual(j.isDefault, true);
  assert.strictEqual(j.root, WORK);
  const dir = tmpDir('opt-tree');
  fs.mkdirSync(path.join(dir, 'docs', 'sub'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs', 'a.md'), 'A');
  fs.writeFileSync(path.join(dir, 'docs', 'sub', 'b.md'), 'B');
  // 相对 WORK_DIR 的路径
  const rel = path.relative(WORK, dir).split(path.sep).join('/');
  r = await post('/api/config/optimization-tree', { path: rel });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.root, path.resolve(dir));
  assert.strictEqual(JSON.parse(fs.readFileSync(cfgPath, 'utf8')).optimizationTreeDir, rel);
  const tr = await fetch(base + '/api/files/tree');
  const tree = await tr.json();
  assert.strictEqual(tree.root, path.resolve(dir));
  assert.deepStrictEqual(tree.tree.map(x => x.name), ['docs']);
  const subDir = tree.tree[0].children.find(x => x.name === 'sub');
  assert.deepStrictEqual(subDir.children.map(x => x.path), ['docs/sub/b.md']);
  // 绝对路径原样保存
  r = await post('/api/config/optimization-tree', { path: dir });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(JSON.parse(fs.readFileSync(cfgPath, 'utf8')).optimizationTreeDir, dir);
  // 不存在的目录被拒绝，原配置保持
  r = await post('/api/config/optimization-tree', { path: path.join(dir, 'missing') });
  assert.strictEqual(r.status, 400);
  assert.strictEqual(r.json.error, 'TREE_DIR_NOT_FOUND');
  assert.strictEqual(JSON.parse(fs.readFileSync(cfgPath, 'utf8')).optimizationTreeDir, dir);
  // 恢复默认
  r = await post('/api/config/optimization-tree', { path: '' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.isDefault, true);
  j = await (await fetch(base + '/api/config/optimization-tree')).json();
  assert.strictEqual(j.root, WORK);
  // 知识文件复制使用同一根目录
  const kb = I.collectExportKnowledge([{ path: 'docs/a.md' }], dir);
  assert.strictEqual(kb.list.length, 1);
  assert.throws(() => I.collectExportKnowledge([{ path: '../server.js' }], dir), /越界/);
});

test('historylog POST 净化文件名，不逃出 .historylog', async () => {
  const r = await post('/api/prompt/historylog', { fileName: '../evil.md', content: 'x' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(fs.readdirSync(HIST).length, 1);
});

test('historylog POST 保留 .json 扩展名（Builder-json），不再生成 .json.md', async () => {
  const dir = HIST;
  const r = await post('/api/prompt/historylog', { fileName: 'prompt-20261216-101010-abc.json', content: '{"a":1}' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.file, 'prompt-20261216-101010-abc.json');
  assert.ok(fs.existsSync(path.join(dir, 'prompt-20261216-101010-abc.json')));
  assert.ok(!fs.existsSync(path.join(dir, 'prompt-20261216-101010-abc.json.md')));
  assert.strictEqual(fs.readFileSync(path.join(dir, 'prompt-20261216-101010-abc.json'), 'utf8'), '{"a":1}');
  // 非法字符仍净化；未知扩展名按 .md 处理
  const r2 = await post('/api/prompt/historylog', { fileName: 'a/b.json', content: '{}' });
  assert.strictEqual(r2.status, 200);
  assert.strictEqual(r2.json.file, 'a-b.json');
});

test('2026-12-18：Builder 同秒同名不覆盖、不 +1，返回 409；overwrite 仅供测试', async () => {
  const dir = HIST;
  const name = '测试A-节点1-20261218120000-Builder.md';
  const r1 = await post('/api/prompt/historylog', { fileName: name, content: 'v1' });
  assert.strictEqual(r1.status, 200, JSON.stringify(r1.json));
  const r2 = await post('/api/prompt/historylog', { fileName: name, content: 'v2' });
  assert.strictEqual(r2.status, 409);
  assert.strictEqual(r2.json.error, 'FILE_EXISTS');
  assert.strictEqual(fs.readFileSync(path.join(dir, name), 'utf8'), 'v1', '原文件未被覆盖');
  const r3 = await post('/api/prompt/historylog', { fileName: name, content: 'v3', overwrite: true });
  assert.strictEqual(r3.status, 200);
  assert.strictEqual(fs.readFileSync(path.join(dir, name), 'utf8'), 'v3');
});

test('2026-12-18：HistoryLog 文件名/节点标题/最近5个/最近1天/类型筛选', async () => {
  for (let i = 0; i < 7; i++) {
    const ext = i % 2 === 0 ? 'md' : 'json';
    const body = ext === 'json'
      ? JSON.stringify({ schema: 2, nodes: [{ title: '节点标题' + i }] }, null, 2)
      : '# t\n\n```vcsop\n{"title": "节点标题' + i + '"}\n```\n';
    const r = await post('/api/prompt/historylog', { fileName: '文件' + i + '-builder.' + ext, content: body });
    assert.strictEqual(r.status, 200);
  }
  const q = async (qs) => (await fetch(base + '/api/prompt/historylog?' + qs + '&limit=50')).json();
  let j = await q('mode=name&q=' + encodeURIComponent('文件3'));
  assert.ok(j.files.some(f => f.name.indexOf('文件3-') === 0));
  j = await q('mode=title&q=' + encodeURIComponent('节点标题5'));
  assert.ok(j.files.some(f => f.name.indexOf('文件5-') === 0), 'JSON/MD 内容中的 title 可命中');
  j = await q('mode=recent5');
  assert.strictEqual(j.files.length, 5);
  assert.strictEqual(j.total, 5);
  j = await q('mode=day1&types=md');
  assert.ok(j.files.length > 0 && j.files.every(f => /\.md$/i.test(f.name)));
  j = await q('types=json');
  assert.ok(j.files.length > 0 && j.files.every(f => /\.json$/i.test(f.name)));
});

test('2026-12-18：POST /api/prompt/config 保存配置并保留其他键', async () => {
  const cfgPath = path.join(LIB, 'promptTemplateConfig.json');
  fs.writeFileSync(cfgPath, JSON.stringify({ promptTemplateType: [{ id: 'Development', order: 1, promptTemplateTypeName: '开发实施' }], promptTemplateTags: [] }, null, 2));
  const before = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const next = Object.assign({}, before, { promptTemplateScope: [{ id: 'Global', order: 1, promptTemplateScopeName: 'Global' }] });
  const r = await post('/api/prompt/config', next);
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  const after = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  assert.strictEqual(after.promptTemplateScope.length, 1);
  assert.deepStrictEqual(after.promptTemplateType, before.promptTemplateType);
});

// ---------- B3 索引缓存 / B4 静态资源缓存 ----------

const http = require('node:http');
const zlib = require('node:zlib');

function rawGet(pathname, headers) {
  return new Promise((resolve, reject) => {
    const req = http.get(base + pathname, { headers: headers || {} }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
  });
}

test('B4：静态资源 ETag/Last-Modified；If-None-Match 命中 304 且无响应体', async () => {
  const css = await fetch(base + '/styles/main.css');
  assert.strictEqual(css.status, 200);
  const etag = css.headers.get('etag');
  assert.ok(etag && etag.startsWith('W/"'), 'etag=' + etag);
  assert.ok(css.headers.get('last-modified'));
  assert.match(css.headers.get('cache-control') || '', /no-cache/);
  assert.ok(!/no-store/.test(css.headers.get('cache-control') || ''), '不再 no-store');
  await css.arrayBuffer();

  const again = await fetch(base + '/styles/main.css', { headers: { 'If-None-Match': etag } });
  assert.strictEqual(again.status, 304);
  assert.strictEqual((await again.arrayBuffer()).byteLength, 0);
  // 错误的 ETag 不命中
  const miss = await fetch(base + '/styles/main.css', { headers: { 'If-None-Match': 'W/"0-0"' } });
  assert.strictEqual(miss.status, 200);
  await miss.arrayBuffer();
});

test('离线：/favicon.ico 返回本地图标 200（不再 404），且页面样式无外部字体 @import', async () => {
  const r = await fetch(base + '/favicon.ico');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.headers.get('content-type'), 'image/png');
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles', 'main.css'), 'utf8');
  assert.ok(!/fonts\.(googleapis|gstatic)/.test(css), 'main.css 不应引用 Google Fonts');
  assert.ok(!/@import\s+url\(['"]?https?:/.test(css), 'main.css 不应有外部 @import');
});

test('B4：文本资源按 Accept-Encoding 返回 gzip，解压后与原文一致；API 响应不变', async () => {
  const plain = await rawGet('/styles/main.css', {});
  assert.ok(plain.body.length > 1024, 'main.css 应大于 1KB，实际 ' + plain.body.length);
  assert.strictEqual(plain.headers['content-encoding'], undefined);
  // Vary 的值是请求头名 Accept-Encoding，不是 gzip（HTTP 规范）
  assert.match(plain.headers['vary'] || '', /accept-encoding/i);

  const gz = await rawGet('/styles/main.css', { 'Accept-Encoding': 'gzip' });
  assert.strictEqual(gz.status, 200);
  assert.strictEqual(gz.headers['content-encoding'], 'gzip');
  assert.ok(gz.body.length < plain.body.length, 'gzip 应更小');
  assert.ok(zlib.gunzipSync(gz.body).equals(plain.body));

  const api = await rawGet('/api/todo/files', { 'Accept-Encoding': 'gzip' });
  assert.strictEqual(api.status, 200);
  assert.strictEqual(api.headers['content-encoding'], undefined, 'API 不 gzip');
  assert.ok(JSON.parse(api.body.toString('utf8')).files);
});

test('B3：/api/todo/files 缓存——接口写入立即可见；外部新增/删除文件也能刷新', async () => {
  await post('/api/todo/save', { file: 'cache-a.md', content: '1' });
  let j = await (await fetch(base + '/api/todo/files')).json();
  assert.ok(j.files.some(f => f.name === 'cache-a.md'));

  fs.writeFileSync(path.join(TODO, 'cache-b.md'), '2');
  j = await (await fetch(base + '/api/todo/files')).json();
  assert.ok(j.files.some(f => f.name === 'cache-b.md'), '外部新增文件可见');

  await post('/api/todo/save', { file: 'cache-c.md', content: '3' });
  j = await (await fetch(base + '/api/todo/files')).json();
  assert.ok(j.files.some(f => f.name === 'cache-c.md'));

  fs.unlinkSync(path.join(TODO, 'cache-c.md'));
  j = await (await fetch(base + '/api/todo/files')).json();
  assert.ok(!j.files.some(f => f.name === 'cache-c.md'), '删除后消失');
});

test('B3：historylog 搜索缓存——写入后立即反映新内容，旧内容不再命中', async () => {
  await post('/api/prompt/historylog', { fileName: 'search-1.md', content: 'Alpha keyword' });
  const q = async (search, searchType) => (await fetch(base + '/api/prompt/historylog?search=' + encodeURIComponent(search) + '&searchType=' + searchType + '&limit=50')).json();

  let j = await q('alpha', 'keyword');
  assert.ok(j.files.some(f => f.name === 'search-1.md'));
  assert.ok(!('lowerText' in j.files[0]) && !('dir' in j.files[0]), '响应不带内部字段');

  await post('/api/prompt/historylog', { fileName: 'search-1.md', content: 'Beta keyword', overwrite: true });
  j = await q('beta', 'keyword');
  assert.ok(j.files.some(f => f.name === 'search-1.md'), '新内容命中');
  j = await q('alpha', 'keyword');
  assert.ok(!j.files.some(f => f.name === 'search-1.md'), '旧内容不再命中');

  j = await q('search-1', 'uuid');
  assert.ok(j.files.some(f => f.name === 'search-1.md'), 'uuid 类型按文件名');
});

// ---------- 6C 日志方案 A：双文件 server.log / client.log ----------

test('LOG：POST /api/log 写入 client.log；GET /api/log/tail 读取末尾行；/api/config 返回日志路径', async () => {
  const r = await fetch(base + '/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level: 'error', msg: '保存失败: 测试', data: { file: 'A.md' } }) });
  assert.strictEqual(r.status, 204);
  await fetch(base + '/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level: 'info', msg: '设置变更：md_theme' }) });

  const clientFile = I.logPath('client');
  assert.ok(clientFile.endsWith(path.join('logs', 'client.log')), clientFile);
  assert.strictEqual(path.dirname(clientFile), I.getLogDir());
  const lines = fs.readFileSync(clientFile, 'utf-8').split('\n').filter(Boolean);
  assert.ok(lines.length >= 2, '至少两条客户端日志');
  const last = JSON.parse(lines[lines.length - 1]);
  assert.strictEqual(last.level, 'info');
  assert.strictEqual(last.msg, '设置变更：md_theme');
  assert.ok(last.t && !Number.isNaN(Date.parse(last.t)), '带 ISO 时间戳');
  const first = JSON.parse(lines[lines.length - 2]);
  assert.strictEqual(first.level, 'error');
  assert.ok(String(first.data).includes('A.md'), 'data 记录文件名摘要');

  const tail = await (await fetch(base + '/api/log/tail?stream=client&lines=1')).json();
  assert.strictEqual(tail.stream, 'client');
  assert.strictEqual(tail.file, clientFile);
  assert.strictEqual(tail.lines.length, 1);
  assert.strictEqual(JSON.parse(tail.lines[0]).msg, '设置变更：md_theme');
  assert.ok(Array.isArray((await (await fetch(base + '/api/log/tail?stream=server&lines=50')).json()).lines), 'server 流可读取（文件可能尚未创建）');

  const cfg = await (await fetch(base + '/api/config')).json();
  assert.strictEqual(cfg.logDir, I.getLogDir());
  assert.strictEqual(cfg.serverLog, I.logPath('server'));
  assert.strictEqual(cfg.clientLog, clientFile);
});

test('LOG：非法/超长 body 被拒绝；服务端写操作与 4xx 记入 server.log；debug 级默认不写', async () => {
  const bad = await fetch(base + '/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'not-json' });
  assert.strictEqual(bad.status, 400);
  const big = await fetch(base + '/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ msg: 'x'.repeat(70 * 1024) }) });
  assert.strictEqual(big.status, 413);
  const unknown = await fetch(base + '/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level: 'hax', msg: 'unknown level' }) });
  assert.strictEqual(unknown.status, 204);

  // 写操作（POST）与 4xx 响应写入 server.log；GET 成功不记
  await post('/api/todo/save', { file: 'LOG.md', content: 'log test' });
  await fetch(base + '/api/todo/read?file=' + encodeURIComponent('../server.js'));
  await new Promise(r => setTimeout(r, 100)); // 等 res 'finish' 事件落盘
  const serverLines = I.readLogTail('server', 500).map(l => JSON.parse(l));
  assert.ok(serverLines.some(l => l.msg === 'POST /api/todo/save' && l.data.includes('200')), 'POST save 记 info');
  assert.ok(serverLines.some(l => l.msg.startsWith('GET /api/todo/read') && l.level === 'warn'), '4xx 记 warn');
  assert.ok(!serverLines.some(l => l.msg === 'GET /api/todo/files'), 'GET 成功不记');
  assert.ok(!serverLines.some(l => l.level === 'debug'), 'MD2MIND_LOG_LEVEL=silent 时无 debug');
  assert.ok(fs.readFileSync(I.logPath('client'), 'utf-8').includes('unknown level'), '未知 level 归为 info 仍写入');
});

test('批次1 C：日志队列——writeLogLine 只入队，异步批量落盘；flushLogQueue 后立即可读；读 tail 前同步落盘', async () => {
  const file = I.logPath('server');
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf-8').split('\n').filter(Boolean).length : 0;
  I.writeLogLine('server', 'info', 'queued-a-' + Date.now(), { k: 1 });
  I.writeLogLine('server', 'warn', 'queued-b-' + Date.now(), null);
  assert.ok(I.logQueues.has(file), '写日志只入队');
  await I.flushLogQueue(file);
  const lines = fs.readFileSync(file, 'utf-8').split('\n').filter(Boolean);
  assert.ok(lines.length >= before + 2, '批量落盘两条');
  const a = JSON.parse(lines[lines.length - 2]);
  const b = JSON.parse(lines[lines.length - 1]);
  assert.ok(a.msg.startsWith('queued-a-') && b.msg.startsWith('queued-b-'), '顺序保持');
  assert.strictEqual(b.level, 'warn');
  assert.ok(a.t && !Number.isNaN(Date.parse(a.t)));
  // 入队后不 flush，直接读 tail：readLogTail 先同步落盘，能读到
  I.writeLogLine('server', 'error', 'queued-sync-' + Date.now(), null);
  const tail = I.readLogTail('server', 1);
  assert.strictEqual(tail.length, 1);
  assert.ok(JSON.parse(tail[0]).msg.startsWith('queued-sync-'), 'readLogTail 前同步落盘');
});

test('LOG：超过 5MB 轮转为 server.log.1，保留 5 份', () => {
  const f = path.join(tmpDir('logrotate'), 'server.log');
  fs.writeFileSync(f, 'x'.repeat(I.LOG_MAX_BYTES + 10));
  I.rotateLogIfNeeded(f);
  assert.ok(!fs.existsSync(f), '当前文件被轮转');
  assert.ok(fs.existsSync(f + '.1'));
  fs.writeFileSync(f, 'new');
  for (let i = 0; i < I.LOG_KEEP + 3; i++) {
    fs.writeFileSync(f, 'x'.repeat(I.LOG_MAX_BYTES + 10));
    I.rotateLogIfNeeded(f);
  }
  for (let i = 1; i <= I.LOG_KEEP; i++) assert.ok(fs.existsSync(f + '.' + i), '.', i);
  assert.ok(!fs.existsSync(f + '.' + (I.LOG_KEEP + 1)), '不保留第 6 份');
});

// ---------- B1：框架独占创建 / md+json 成对保存 ----------

function pairFixture(prefix) {
  const bundleId = 'deck-test-' + prefix + '-' + Date.now() + '-' + Math.random().toString(16).slice(2);
  const base = '回归-' + prefix + '-' + Date.now() + '-' + Math.random().toString(16).slice(2, 8);
  const mdFile = base + '.md';
  const jsonFile = base + '.json';
  const mdContent = '# 内容框架\n\nbundleId: ' + bundleId + '\n';
  const jsonContent = JSON.stringify({ schema: 'vcsop-content-framework/1', bundle: { id: bundleId, mdFile, jsonFile }, structure: { nodes: [] } }, null, 2) + '\n';
  return { bundleId, mdFile, jsonFile, mdFileName: mdFile, jsonFileName: jsonFile, mdContent, jsonContent };
}

test('B1 createOnly：独占创建成功；同名 409 不覆盖；并发只成功一个', async () => {
  const dir = tmpDir('create-only');
  const file = path.join(dir, '任务.md');
  I.createOnlyFile(file, 'v1');
  assert.throws(() => I.createOnlyFile(file, 'v2'), e => e.code === 'FILE_EXISTS');
  assert.strictEqual(fs.readFileSync(file, 'utf8'), 'v1');
  const name = 'frame-create-' + Date.now() + '.md';
  const body = { file: name, content: '# 新任务\n', createOnly: true };
  // 独占创建是幂等冲突断言：NAS 高负载偶发响应连接重置，仅此处重试一次。
  // 不重试普通 POST，以免隐藏真实保存失败；服务器仍需恰好 200/409 各一个。
  const createPost = async () => {
    try { return await post('/api/todo/save', body); }
    catch (e) {
      if (e.cause && e.cause.code === 'ECONNRESET') {
        await new Promise(r => setTimeout(r, 100));
        return post('/api/todo/save', body);
      }
      throw e;
    }
  };
  const rs = await Promise.all([createPost(), createPost()]);
  assert.deepStrictEqual(rs.map(r => r.status).sort(), [200, 409]);
  assert.strictEqual(fs.readFileSync(path.join(TODO, name), 'utf8'), '# 新任务\n');
});

test('B1 pair：md/json 成功成对保存，HistoryLog 立即列出；同名 409 两个都不覆盖', async () => {
  const f = pairFixture('success');
  let r = await post('/api/prompt/historylog/pair', f);
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.bundleId, f.bundleId);
  const dir = HIST;
  assert.strictEqual(fs.readFileSync(path.join(dir, f.mdFile), 'utf8'), f.mdContent);
  assert.strictEqual(fs.readFileSync(path.join(dir, f.jsonFile), 'utf8'), f.jsonContent);
  const list = await (await fetch(base + '/api/prompt/historylog?limit=500')).json();
  assert.ok(list.files.some(x => x.name === f.mdFile));
  assert.ok(list.files.some(x => x.name === f.jsonFile));
  assert.strictEqual(fs.readdirSync(dir).filter(n => n.endsWith('.tmp')).length, 0);
  r = await post('/api/prompt/historylog/pair', { ...f, mdContent: 'changed', jsonContent: 'changed' });
  assert.strictEqual(r.status, 409);
  assert.strictEqual(r.json.error, 'FILE_EXISTS');
  assert.strictEqual(fs.readFileSync(path.join(dir, f.mdFile), 'utf8'), f.mdContent);
  assert.strictEqual(fs.readFileSync(path.join(dir, f.jsonFile), 'utf8'), f.jsonContent);
});

test('B1 pair：任一同名冲突，另一个文件也不新建；既有文件不变', async () => {
  for (const existing of ['md', 'json']) {
    const f = pairFixture('conflict-' + existing);
    const name = existing === 'md' ? f.mdFile : f.jsonFile;
    await post('/api/prompt/historylog', { fileName: name, content: 'keep' });
    const r = await post('/api/prompt/historylog/pair', f);
    assert.strictEqual(r.status, 409);
    const dir = HIST;
    const other = existing === 'md' ? f.jsonFile : f.mdFile;
    assert.strictEqual(fs.existsSync(path.join(dir, other)), false, '冲突时不能留半对文件');
    assert.strictEqual(fs.readFileSync(path.join(dir, name), 'utf8'), 'keep');
  }
});

test('B1 pair：并发同名只允许一对成功，失败请求不删除另一请求的合法文件', async () => {
  const f = pairFixture('concurrent');
  const rs = await Promise.all([post('/api/prompt/historylog/pair', f), post('/api/prompt/historylog/pair', f)]);
  assert.deepStrictEqual(rs.map(r => r.status).sort(), [200, 409]);
  const dir = HIST;
  assert.strictEqual(fs.readFileSync(path.join(dir, f.mdFile), 'utf8'), f.mdContent);
  assert.strictEqual(fs.readFileSync(path.join(dir, f.jsonFile), 'utf8'), f.jsonContent);
  assert.strictEqual(fs.readdirSync(dir).filter(n => n.includes(f.bundleId)).length, 0);
});

test('B1 pair：非法路径、扩展名/基名不一致、bundleId 不一致、坏 JSON 阻止且不落盘', async () => {
  const f = pairFixture('validation');
  const bad = [
    { ...f, mdFileName: '../x.md' },
    { ...f, jsonFileName: '../x.json' },
    { ...f, jsonFileName: f.mdFile },
    { ...f, jsonFileName: f.jsonFile.replace('.json', '-other.json') },
    { ...f, bundleId: 'wrong-bundle' },
    { ...f, jsonContent: 'not-json' },
    { ...f, mdContent: 'no bundle id here' }
  ];
  const dir = HIST;
  for (const payload of bad) {
    const r = await post('/api/prompt/historylog/pair', payload);
    assert.ok(r.status >= 400 && r.status < 500, JSON.stringify(r.json));
    assert.strictEqual(fs.existsSync(path.join(dir, f.mdFile)), false);
    assert.strictEqual(fs.existsSync(path.join(dir, f.jsonFile)), false);
  }
  assert.strictEqual(fs.readdirSync(dir).filter(n => n.endsWith('.tmp')).length, 0);
});

test('B1 pair：第二份提交失败回滚第一份，无临时文件，journal 调用者不触发', () => {
  const dir = tmpDir('pair-rollback');
  const f = pairFixture('rollback');
  const { mdFileName, jsonFileName, mdContent, jsonContent, bundleId } = f;
  try {
    I.setPairTestHook(stage => { if (stage === 'afterMd') { const e = new Error('模拟第二份写入失败'); e.code = 'TEST_SECOND_FAIL'; throw e; } });
    assert.throws(() => I.savePair(dir, mdFileName, mdContent, jsonFileName, jsonContent, bundleId), e => e.code === 'TEST_SECOND_FAIL' && e.rollbackOk === true);
    assert.strictEqual(fs.existsSync(path.join(dir, mdFileName)), false);
    assert.strictEqual(fs.existsSync(path.join(dir, jsonFileName)), false);
    assert.deepStrictEqual(fs.readdirSync(dir).filter(n => n.endsWith('.tmp')), []);
    I.setPairTestHook(null);
    const ok = I.savePair(dir, mdFileName, mdContent, jsonFileName, jsonContent, bundleId);
    assert.strictEqual(ok.success, true);
    assert.strictEqual(fs.readFileSync(path.join(dir, mdFileName), 'utf8'), mdContent);
  } finally { I.setPairTestHook(null); }
});

test('服务关闭连接回收：清理空闲 keep-alive，但保留在途写请求', async () => {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  try {
    let idleSocket;
    await new Promise((resolve, reject) => {
      const req = http.get(base + '/api/config', { agent }, res => {
        idleSocket = req.socket;
        res.resume();
        res.on('end', resolve);
      });
      req.on('error', reject);
    });
    assert.ok(idleSocket && !idleSocket.destroyed, '响应完成后 socket 仍处于 keep-alive 空闲状态');
    const idleClosed = new Promise(resolve => idleSocket.once('close', resolve));
    assert.ok(I.closeIdleServerConnections() >= 1, '至少回收一个空闲连接');
    await idleClosed;
    assert.ok(idleSocket.destroyed, '空闲 socket 已关闭');

    const payload = JSON.stringify({ file: 'stop-grace.md', content: 'saved' });
    // 空闲回收后复用同一 Agent 存在 Node 客户端 close/池清理竞态，可能选中已关闭 socket。
    // 本用例验证服务端保留在途请求，使用新 Agent，避免把客户端回收竞态误判为服务端 Bug。
    agent.destroy();
    const writeAgent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    let activeSocket;
    let request;
    try {
      const response = new Promise((resolve, reject) => {
        request = http.request(base + '/api/todo/save', {
          method: 'POST', agent: writeAgent,
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
        }, res => { activeSocket = request.socket; res.resume(); res.on('end', () => resolve(res.statusCode)); });
        request.on('socket', socket => { activeSocket = socket; });
        request.on('error', reject);
        // 只发请求头，服务端必须等正文，避免高负载下请求完成过快而错过在途计数。
        request.flushHeaders();
      });
      const parsedBy = Date.now() + 1500;
      while (Date.now() < parsedBy && I.getServerConnectionStats().activeRequests < 1) await new Promise(resolve => setTimeout(resolve, 5));
      assert.ok(I.getServerConnectionStats().activeRequests >= 1, '服务端已登记在途请求（不依赖固定10ms握手时序）');
      assert.ok(activeSocket && !activeSocket.destroyed, '未完成的请求仍保持连接');
      I.closeIdleServerConnections();
      assert.ok(!activeSocket.destroyed, '空闲回收不会中断在途写请求');
      request.write(payload.slice(0, 8));
      setTimeout(() => request.end(payload.slice(8)), 30);
      assert.strictEqual(await response, 200, '在途保存正常完成');
      assert.strictEqual(fs.readFileSync(path.join(TODO, 'stop-grace.md'), 'utf8'), 'saved');
    } finally { writeAgent.destroy(); }
  } finally { agent.destroy(); }

  const extension = fs.readFileSync(path.join(__dirname, '..', 'hosts', 'extension.js'), 'utf8');
  assert.ok(extension.includes('SERVER_STOP_GRACE_MS = 5000'), '停服有界宽限');
  assert.ok(extension.includes('closeIdleServerConnections'), '旧 Node 有空闲连接回退');
  assert.ok(extension.includes('closeAllServerConnections'), '超时后能强制回收遗留连接');
});

test('停服复现：server.close 等待未结束请求；强制回收连接后关闭回调完成', async () => {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  let req;
  try {
    let activeSocket;
    const requestError = new Promise(resolve => {
      req = http.request(base + '/api/todo/save', {
        method: 'POST', agent,
        headers: { 'Content-Type': 'application/json', 'Content-Length': 1000 }
      });
      req.on('socket', socket => { activeSocket = socket; });
      req.on('error', resolve);
      req.write('{"file":'); // 故意保持 body 未完成，模拟停服时仍在途的请求。
    });
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.ok(activeSocket && !activeSocket.destroyed, '在途请求已建立');

    let closeCompleted = false;
    const closed = new Promise(resolve => serverMod.server.close(() => { closeCompleted = true; resolve(); }));
    I.closeIdleServerConnections();
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.strictEqual(closeCompleted, false, '仅调用 server.close 时，未结束请求会阻止关闭回调');

    I.closeAllServerConnections();
    await Promise.race([closed, new Promise((_, reject) => setTimeout(() => reject(new Error('close callback timeout')), 1000))]);
    assert.strictEqual(closeCompleted, true, '强制回收 socket 后 server.close 回调完成');
    await requestError;
  } finally { if (req) req.destroy(); agent.destroy(); }
});
