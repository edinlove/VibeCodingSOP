// 2026-12-24：文件系统与服务分离（<数据目录>/vcsop）专项测试。临时目录在项目根 tmp/ 下并自动清理。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '..');
const TEMP = fs.mkdtempSync(path.join(ROOT, 'tmp', 'datadir-'));
const S = require(path.join(ROOT, 'hosts', 'server.js'));
const I = S._internal;

function dir(name) { const d = path.join(TEMP, name); fs.mkdirSync(d, { recursive: true }); return d; }
function put(root, rel, text) { const f = path.join(root, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
function seedFixture() {
  const seed = dir('seed-' + Math.random().toString(16).slice(2));
  put(seed, 'library/promptTemplateConfig.json', '{"promptTemplateType":[]}\n');
  put(seed, 'library/promptTemplateLibrary.json', '{"template":[{"promptTemplateID":"p-15","promptTemplateTitle":"内置主指令","promptTemplateEnabled":true,"promptTemplateDeckRole":"llmInstruction","promptTemplateVersion":"1.0.0","promptTemplateContent":{"file":"./library/llm-instructions/内置主指令.md","inline":""},"promptTemplateDescription":""}]}\n');
  put(seed, 'library/llm-instructions/内置主指令.md', '# 主指令\n');
  put(seed, 'frameworks/framework-config.json', '{"schema":"vcsop-framework-index/1","frameworks":[]}\n');
  put(seed, 'frameworks/generic/framework.json', '{"schema":"vcsop-framework/1","id":"generic"}\n');
  return seed;
}
// 最小 Git index v2：DIRC + 版本 + 条数 + 每条 62 字节头 + 路径（含 0），按 8 字节对齐
function gitIndex(names) {
  const parts = [Buffer.from('DIRC'), Buffer.alloc(8)];
  parts[1].writeUInt32BE(2, 0); parts[1].writeUInt32BE(names.length, 4);
  for (const name of names) {
    const b = Buffer.from(name, 'utf8');
    const head = Buffer.alloc(62);
    head.writeUInt16BE(Math.min(b.length, 0xfff), 60);
    // 真实格式：62 + 名称 + 1~8 个 NUL，使整条为 8 的倍数
    const pad = 8 - ((62 + b.length) % 8);
    parts.push(head, b, Buffer.alloc(pad));
  }
  return Buffer.concat(parts);
}
test.after(() => { fs.rmSync(TEMP, { recursive: true, force: true }); });

test('实际数据根 = <数据目录>/vcsop；空/相对/绝对路径规则', () => {
  const base = dir('base');
  assert.equal(I.computeWorkDirFrom(base, ''), path.join(base, 'vcsop'), '空 = 数据目录本身');
  assert.equal(I.computeWorkDirFrom(base, '.'), path.join(base, 'vcsop'), '. = 数据目录本身');
  assert.equal(I.computeWorkDirFrom(base, 'docs'), path.join(base, 'docs', 'vcsop'), '相对路径按数据目录解析');
  const abs = path.join(TEMP, 'elsewhere');
  assert.equal(I.computeWorkDirFrom(base, abs), path.join(abs, 'vcsop'), '绝对路径原样使用');
});

test('configureWorkDir 未指定时使用默认数据根（不以项目根直接作数据目录）', () => {
  const prev = S.getWorkDir();
  try {
    I.configureWorkDir();
    assert.equal(path.basename(S.getWorkDir()), 'vcsop');
  } finally { I.configureWorkDir(prev); }
});

test('种子只补缺失：已有用户文件不覆盖；写 seed.json 校验和', () => {
  const seed = seedFixture();
  const work = path.join(dir('seed-work'), 'vcsop');
  fs.mkdirSync(path.join(work, 'library'), { recursive: true });
  fs.writeFileSync(path.join(work, 'library', 'promptTemplateLibrary.json'), '{"template":[]}\n');
  const r1 = I.seedUserData(seed, work);
  assert.equal(r1.ok, true, r1.error);
  const userLib = JSON.parse(fs.readFileSync(path.join(work, 'library', 'promptTemplateLibrary.json'), 'utf8'));
  assert.deepEqual(userLib.template.map(t => t.promptTemplateID), ['p-15'], '只按 ID 补齐缺失的内置 LLM 指令，不整体覆盖用户库');
  assert.ok(fs.existsSync(path.join(work, 'library', 'llm-instructions', '内置主指令.md')));
  assert.ok(fs.existsSync(path.join(work, 'frameworks', 'generic', 'framework.json')));
  const info = JSON.parse(fs.readFileSync(path.join(work, 'seed.json'), 'utf8'));
  assert.match(info.files['frameworks/generic/framework.json'], /^[0-9a-f]{64}$/);
  assert.ok(info.version);
  fs.unlinkSync(path.join(work, 'frameworks', 'framework-config.json'));
  const r2 = I.seedUserData(seed, work);
  assert.deepEqual(r2.copied, ['frameworks/framework-config.json'], '第二次只补删掉的文件');
});

test('数据根写 .gitignore 自我忽略（K3：数据不能被 Git 跟踪）', () => {
  const work = dir('protect');
  I.ensureDataProtection(work);
  assert.equal(fs.readFileSync(path.join(work, '.gitignore'), 'utf8'), '*\n');
  fs.writeFileSync(path.join(work, '.gitignore'), '!keep.md\n');
  I.ensureDataProtection(work);
  assert.equal(fs.readFileSync(path.join(work, '.gitignore'), 'utf8'), '*\n', '缺少 * 时重写');
});

test('Git 防护：数据根已被仓库跟踪时拒绝启动；未跟踪时通过', () => {
  const repo = dir('repo');
  const work = path.join(repo, 'vcsop');
  fs.mkdirSync(work, { recursive: true });
  fs.mkdirSync(path.join(repo, '.git'));
  fs.writeFileSync(path.join(repo, '.git', 'index'), gitIndex(['README.md', 'src/a.js']));
  assert.deepEqual(I.checkDataDirSafety(work), []);
  fs.writeFileSync(path.join(repo, '.git', 'index'), gitIndex(['README.md', 'vcsop/todos/a.md']));
  const errs = I.checkDataDirSafety(work);
  assert.equal(errs.length, 1);
  assert.match(errs[0], /vcsop\/todos\/a\.md/);
  assert.throws(() => S.startServer(0, work, { seed: false }), /Git 跟踪/);
});

test('Git 防护：数据根位于插件安装目录内时拒绝启动（升级插件会删除旧包目录）', () => {
  const pkg = dir('fake-extension');
  fs.writeFileSync(path.join(pkg, 'extension.js'), '// host\n');
  const work = path.join(pkg, 'vcsop');
  const errs = I.checkDataDirSafety(work, pkg);
  assert.equal(errs.length, 1);
  assert.match(errs[0], /插件安装目录/);
  const outside = I.checkDataDirSafety(path.join(TEMP, 'outside-vcsop'), pkg);
  assert.ok(!outside.some(e => /插件安装目录/.test(e)));
});

test('parseGitIndexPaths：非 index 数据与 v4 返回空数组', () => {
  assert.deepEqual(I.parseGitIndexPaths(Buffer.from('not a git index')), []);
  const v4 = Buffer.from('DIRC'); const b = Buffer.alloc(8); b.writeUInt32BE(4, 0); b.writeUInt32BE(1, 4);
  assert.deepEqual(I.parseGitIndexPaths(Buffer.concat([v4, b])), []);
  assert.deepEqual(I.parseGitIndexPaths(gitIndex(['中文/文件.md'])), ['中文/文件.md']);
});

test('HTTP：/api/frameworks 读取用户数据目录；穿越与缺失拒绝', async () => {
  const work = path.join(dir('http-work'), 'vcsop');
  put(work, 'frameworks/framework-config.json', '{"schema":"vcsop-framework-index/1","frameworks":[]}');
  put(work, 'frameworks/generic/outline.md', '# 大纲\n');
  S.startServer(0, work, { seed: false });
  await new Promise((res, rej) => { if (S.server.listening) return res(); S.server.once('listening', res); S.server.once('error', rej); });
  const port = S.server.address().port;
  const get = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => { const c = []; r.on('data', d => c.push(d)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(c).toString() })); }).on('error', rej));
  try {
    const idx = await get('/api/frameworks/index.json');
    assert.equal(idx.status, 200);
    assert.match(idx.headers['content-type'], /application\/json/);
    assert.equal(idx.headers['cache-control'], 'no-store');
    const md = await get('/api/frameworks/generic/outline.md');
    assert.equal(md.status, 200);
    assert.equal(md.body, '# 大纲\n');
    assert.equal((await get('/api/frameworks/..%2F..%2Fpackage.json')).status, 403);
    assert.equal((await get('/api/frameworks/generic')).status, 404);
    assert.equal((await get('/api/frameworks/missing.json')).status, 404);
    const cfg = JSON.parse((await get('/api/config')).body);
    assert.equal(cfg.workDir, path.resolve(work));
    assert.equal(cfg.dataDir, path.dirname(path.resolve(work)));
    assert.ok(fs.existsSync(path.join(work, '.gitignore')), '启动时写入自我忽略');
  } finally {
    await new Promise(r => S.server.close(r));
  }
});

test('HTTP：框架运行时目录（D3-A）、来源徽标、卡片信息覆盖（D2-A）、分组&标签配置', async () => {
  const work = path.join(dir('meta-work'), 'vcsop');
  const builtinText = '{"schema":"vcsop-framework/1","id":"generic","name":"通用","description":"内置描述","tags":["通用","汇报"],"useCases":["项目进展"],"skeleton":{"title":"R","children":[{"title":"c1","children":[{"title":"c1-1"}]}]},"variants":[{"id":"brief","name":"简报","include":[]}]}\n';
  const sha = t => crypto.createHash('sha256').update(Buffer.from(t, 'utf8')).digest('hex');
  put(work, 'frameworks/generic/framework.json', builtinText);
  put(work, 'frameworks/edited/framework.json', '{"schema":"vcsop-framework/1","id":"edited","description":"用户改过"}\n');
  put(work, 'frameworks/paper/framework.json', '{"schema":"vcsop-framework/1","id":"paper","name":"论文"}\n');
  // 遗留手写 index.json 不再参与（只有一个不存在的条目）
  put(work, 'frameworks/index.json', '{"schema":"vcsop-framework-index/1","frameworks":[{"id":"gone","path":"frameworks/gone/framework.json"}]}');
  put(work, 'seed.json', JSON.stringify({ version: '1.0.27', files: {
    'frameworks/generic/framework.json': sha(builtinText),
    'frameworks/edited/framework.json': sha('{"schema":"vcsop-framework/1","id":"edited"}\n')
  } }));
  S.startServer(0, work, { seed: false });
  await new Promise((res, rej) => { if (S.server.listening) return res(); S.server.once('listening', res); S.server.once('error', rej); });
  const port = S.server.address().port;
  const req = (method, p, body) => new Promise((res, rej) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: body ? { 'Content-Type': 'application/json' } : {} }, resp => {
      const c = []; resp.on('data', d => c.push(d)); resp.on('end', () => { const t = Buffer.concat(c).toString(); let j = null; try { j = JSON.parse(t); } catch (_) { j = null; } res({ status: resp.statusCode, body: j, text: t }); });
    });
    r.on('error', rej); if (body) r.write(body); r.end();
  });
  try {
    const list = (await req('GET', '/api/frameworks/meta')).body;
    assert.equal(list.ok, true);
    assert.equal(list.version, '1.0.27');
    const src = Object.fromEntries(list.frameworks.map(f => [f.id, f.source]));
    assert.deepEqual(src, { edited: 'builtin-modified', generic: 'builtin', paper: 'custom' }, '扫描框架目录，不再读取手写 index.json');
    const g = list.frameworks.find(f => f.id === 'generic');
    assert.equal(g.name, '通用');
    assert.deepEqual(g.tags, ['通用', '汇报']);
    assert.equal(g.nodeCount, 3);
    assert.equal(g.maxDepth, 2);
    assert.deepEqual(g.variants, [{ id: 'brief', name: '简报' }]);
    assert.equal(g.dirPath, 'vcsop/frameworks/generic/');
    assert.ok(list.frameworks.every(f => f.disabled === false && f.favorite === false));
    // 生成的 index.json（兼容旧客户端）
    const idx = JSON.parse((await req('GET', '/api/frameworks/index.json')).text);
    assert.equal(idx.generated, true);
    assert.deepEqual(idx.frameworks.map(f => f.id).sort(), ['edited', 'generic', 'paper']);
    // 卡片信息覆盖：只写 meta.json，framework.json 与来源不变
    const fav = await req('POST', '/api/frameworks/meta', JSON.stringify({ id: 'paper', favorite: true }));
    assert.equal(fav.status, 200);
    const edit = await req('POST', '/api/frameworks/meta', JSON.stringify({ id: 'generic', name: '通用演示（我的名字）', description: '我的描述', tags: ['通用', '汇报', '通用', ' 常用 '], useCases: ['季度总结'], defaultVariant: 'brief' }));
    assert.equal(edit.status, 200, edit.text);
    assert.deepEqual(edit.body.framework.tags, ['通用', '汇报', '常用']);
    assert.equal(edit.body.framework.defaultVariant, 'brief');
    assert.equal(edit.body.framework.source, 'builtin');
    assert.equal(fs.readFileSync(path.join(work, 'frameworks', 'generic', 'framework.json'), 'utf8'), builtinText, 'framework.json 不动');
    const metaFile = JSON.parse(fs.readFileSync(path.join(work, 'frameworks', 'generic', 'meta.json'), 'utf8'));
    assert.equal(metaFile.name, '通用演示（我的名字）');
    const idx2 = JSON.parse((await req('GET', '/api/frameworks/index.json')).text);
    assert.equal(idx2.frameworks.find(f => f.id === 'generic').name, '通用演示（我的名字）', '从框架新建列表使用覆盖后的名称');
    const dis = await req('POST', '/api/frameworks/meta', JSON.stringify({ id: 'generic', disabled: true }));
    assert.equal(dis.status, 200);
    assert.equal(JSON.parse(fs.readFileSync(path.join(work, 'frameworks', 'generic', 'meta.json'), 'utf8')).favorite, undefined);
    assert.equal((await req('POST', '/api/frameworks/meta', JSON.stringify({ id: 'generic', defaultVariant: 'nope' }))).status, 400);
    assert.equal((await req('POST', '/api/frameworks/meta', JSON.stringify({ id: 'generic', name: '   ' }))).status, 400);
    const reset = await req('POST', '/api/frameworks/meta', JSON.stringify({ id: 'generic', reset: true }));
    assert.equal(reset.body.framework.name, '通用');
    assert.equal(reset.body.framework.disabled, true, '恢复默认信息保留收藏/停用');
    assert.equal((await req('POST', '/api/frameworks/meta', JSON.stringify({ id: 'nope', disabled: true }))).status, 404);
    assert.equal((await req('POST', '/api/frameworks/meta', JSON.stringify({ id: '', disabled: true }))).status, 400);
    // 分组&标签配置
    const cfg0 = (await req('GET', '/api/frameworks/config')).body;
    assert.equal(cfg0.config.sources.map(s => s.id).join(','), 'builtin,builtin-modified,custom,missing');
    assert.equal(cfg0.config.display.perRow, 3);
    const saved = await req('POST', '/api/frameworks/config', JSON.stringify({ config: {
      groups: [{ id: 'g1', name: '我的分组', tags: ['论文'], ids: ['paper'] }], tags: ['论文', '论文'],
      sources: [{ id: 'custom', name: '我做的' }, { id: 'evil', name: 'x' }], display: { showDisabled: true, perRow: 9, previewWidth: 90 }
    } }));
    assert.equal(saved.status, 200, saved.text);
    assert.deepEqual(saved.body.config.groups, [{ id: 'g1', name: '我的分组', tags: ['论文'], ids: ['paper'] }]);
    assert.deepEqual(saved.body.config.tags, ['论文']);
    assert.deepEqual(saved.body.config.sources.map(s => s.name), ['内置', '内置·已修改', '我做的', '文件缺失']);
    assert.deepEqual(saved.body.config.display, { showDisabled: true, perRow: 3, previewWidth: 60 });
    assert.ok(fs.existsSync(path.join(work, 'frameworks', 'framework-config.json')));
    assert.equal((await req('POST', '/api/frameworks/config', JSON.stringify({ config: [] }))).status, 400);
  } finally {
    await new Promise(r => S.server.close(r));
  }
});

test('HTTP：/api/library/sources 推断 Library 模板来源（内置 / 内置·已修改 / 自定义）', async () => {
  const base = dir('lib-src');
  const work = path.join(base, 'vcsop');
  const seeds = path.join(base, 'seeds');
  const tpl = (id, title, file, ver) => ({ promptTemplateID: id, promptTemplateTitle: title, promptTemplateType: 'Type-a', promptTemplateDeckRole: 'general', promptTemplateEnabled: true, promptTemplateVersion: ver || { major: 1, minor: 0, patch: 0 }, promptTemplateContent: { file: file, inline: '' } });
  const seedBody = '# 内置主指令\n';
  put(seeds, 'library/promptTemplateLibrary.json', JSON.stringify({ template: [tpl('p-15', '内置主指令', './library/llm-instructions/内置主指令.md'), tpl('p-7', '内置规则', './library/rules/内置规则.md'), tpl('p-8', '内置片段', './library/snippets/片段.md', { major: 1, minor: 1, patch: 0 })] }));
  put(seeds, 'library/llm-instructions/内置主指令.md', seedBody);
  put(seeds, 'library/rules/内置规则.md', '# 规则\n');
  put(seeds, 'library/snippets/片段.md', '## 片段 v1.1\n');
  put(work, 'library/promptTemplateLibrary.json', JSON.stringify({ template: [
    tpl('p-15', '内置主指令', './library/llm-instructions/内置主指令.md'),
    tpl('p-7', '我改过的规则', './library/rules/内置规则.md'),
    tpl('p-8', '内置片段', './library/snippets/片段.md'),
    tpl('p-99', '我自己的模板', './library/general/我的.md')
  ] }));
  put(work, 'library/llm-instructions/内置主指令.md', seedBody);
  put(work, 'library/rules/内置规则.md', '# 规则（用户改过）\n');
  put(work, 'library/snippets/片段.md', '## 片段 v1.0\n');
  const sha = t => crypto.createHash('sha256').update(Buffer.from(t, 'utf8')).digest('hex');
  put(work, 'seed.json', JSON.stringify({ version: '1.0.27', files: {
    'library/llm-instructions/内置主指令.md': sha(seedBody), 'library/rules/内置规则.md': sha('# 规则\n'), 'library/snippets/片段.md': sha('## 片段 v1.0\n')
  }, versions: { 'library/snippets/片段.md': '1.0.0' } }));
  process.env.MD2MIND_SEEDS_DIR = seeds;
  S.startServer(0, work, { seed: false });
  await new Promise((res, rej) => { if (S.server.listening) return res(); S.server.once('listening', res); S.server.once('error', rej); });
  const port = S.server.address().port;
  try {
    const body = await new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: '/api/library/sources' }, r => { const c = []; r.on('data', d => c.push(d)); r.on('end', () => res(Buffer.concat(c).toString())); }).on('error', rej));
    const j = JSON.parse(body);
    assert.deepEqual(j.sources, { 'p-15': 'builtin', 'p-7': 'builtin-modified', 'p-8': 'builtin', 'p-99': 'custom' });
    // P2b 10.7：未改动的旧版=有新版可用（不静默覆盖）；用户修改=modified；一致=same
    assert.equal(j.updates['p-8'].state, 'outdated');
    assert.equal(j.updates['p-8'].shippedVersion, '1.1.0');
    assert.equal(j.updates['p-8'].recordedVersion, '1.0.0');
    assert.equal(j.updates['p-7'].state, 'modified');
    assert.equal(j.updates['p-15'].state, 'same');
    assert.ok(!j.updates['p-99']);
  } finally {
    await new Promise(r => S.server.close(r));
    delete process.env.MD2MIND_SEEDS_DIR;
  }
});
