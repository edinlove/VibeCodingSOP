'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../js/parser.js');
const UUID1 = '11111111-1111-4111-8111-111111111111';
const UUID2 = '22222222-2222-4222-8222-222222222222';
const UUID3 = '33333333-3333-4333-8333-333333333333';
const META = { type: 'R', priority: '1️⃣', status: 'O', module: '核心', estDays: '3', mainline: '🟢', created: '2026-12-17' };
function doc(id, title, body, children, meta, journal) {
  // 正文同时写入文件正文（唯一正文来源）与 JSON body 镜像，二者一致。
  return `# ${title}\n\`\`\`vcsop\n${JSON.stringify({ schema: 2, id, title, meta: Object.assign({}, META, meta), journal: journal || [], body: body || '' }, null, 2)}\n\`\`\`\n${body ? '\n' + body + '\n' : ''}${children || ''}`;
}
function heading(level, id, title, body, meta, journal) {
  return `${'#'.repeat(level)} ${title}\n\`\`\`vcsop\n${JSON.stringify({ schema: 2, id, title, meta: Object.assign({}, META, meta), journal: journal || [], body: body || '' }, null, 2)}\n\`\`\`\n${body ? '\n' + body + '\n' : ''}`;
}
function parsed(md) { return P.parseDocument(md, { generateId: () => UUID3 }); }
function expectOk(root) { const check = P.validateNodeV2(root); assert.equal(check.ok, true, check.errors.join('\n')); }

test('普通多级文档：字段、正文与子节点映射', () => {
  const r = parsed(doc(UUID1, '项目', '根正文', '\n' + heading(2, UUID2, '阶段一', '子正文'))).root;
  assert.equal(r.title, '项目'); assert.equal(r.body, '根正文'); assert.equal(r.request, '根正文');
  assert.equal(r.uuid, r.id); assert.equal(JSON.parse(r.meta).meta.type, 'R'); assert.deepEqual(r.journal, []);
  assert.equal(r.children[0].title, '阶段一'); assert.equal(r.children[0].body, '子正文');
  expectOk(r);
});

test('标题以JSON为准，JSON Type/Status决定结构化字段', () => {
  const md = doc(UUID1, 'JSON标题', '', '', { type: 'P', status: 'D' }).replace('# JSON标题', '# 标题行');
  const r = parsed(md).root;
  assert.equal(r.title, 'JSON标题'); assert.equal(r.type, 'P'); assert.equal(r.status, 'D');
  assert.ok(r._parseWarnings.some(w => w.includes('标题以 JSON 为准')));
});

test('代码围栏中的#不是标题，围栏内容完整保留', () => {
  const body = '```md\n# 不是节点\n- item\n```\n\n~~~js\n# 仍不是节点\n```\n~~~';
  const r = parsed(doc(UUID1, '根', body)).root;
  assert.equal(r.children.length, 0); assert.equal(r.body, body);
  assert.equal(P.serializeDocument(r), doc(UUID1, '根', body));
});

test('未闭合正文围栏不会把后面的#误当标题', () => {
  const body = '```md\n# 未闭合内容';
  const r = parsed(doc(UUID1, '根', body, '\n' + heading(2, UUID2, '非节点'))).root;
  assert.equal(r.children.length, 0); assert.equal(r.body, body + '\n\n' + heading(2, UUID2, '非节点').trimEnd());
});

test('嵌套列表、表格、***保持正文，不自动增加旧模板', () => {
  const body = '- 外层\n  - 内层\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n***\n尾注';
  const r = parsed(doc(UUID1, '根', body)).root;
  assert.equal(r.body, body); assert.ok(r.body.endsWith('***\n尾注'));
  assert.equal(P.serializeDocument(r), doc(UUID1, '根', body));
});

test('标题级别跳变接到最近可容纳的父节点并警告', () => {
  const md = doc(UUID1, '根', '', '\n' + heading(4, UUID2, '跳级'));
  const r = parsed(md).root;
  assert.equal(r.children.length, 1); assert.equal(r.children[0].children.length, 0);
  assert.ok(r._parseWarnings.some(w => w.includes('跳变')));
  expectOk(r);
});

test('缺少元数据：保留全文，禁止保存，不静默丢节点', () => {
  const md = '# 根\n\n## 子\n正文';
  const out = parsed(md); assert.equal(out.root.raw, md);
  assert.ok(out.root.parseError.length); assert.equal(P.validateNodeV2(out.root).ok, false);
  assert.throws(() => P.serializeDocument(out.root), /解析错误/);
});

test('坏JSON与错误schema保留原文和诊断', () => {
  for (const block of ['{bad json', '{"schema":1,"title":"旧"}']) {
    const md = `# 根\n\`\`\`vcsop\n${block}\n\`\`\`\n原正文`;
    const r = parsed(md).root; assert.equal(r.raw, md); assert.equal(r.body, '');
    assert.ok(r.parseError.length); assert.throws(() => P.serializeDocument(r));
  }
});

test('旧版 v1 文件（首行无 # 标题）拒绝解析，保留原文并给出明确提示（不兼容旧格式）', () => {
  const md = 'A\n\n```\nrequirementUUID::4ab9632f-c0ac-416e-bb5e-c6757efdc789\nrequirementStatus::new\n```\n\n> goal & principle\n\n***\n';
  const out = parsed(md);
  assert.equal(out.root.raw, md);
  assert.ok(out.root.parseError.some(e => e.includes('首行必须是根节点标题')));
  assert.equal(P.validateNodeV2(out.root).ok, false);
  assert.ok(P.validateNodeV2(out.root).errors.some(e => e.includes('有解析错误，请修复元数据后再保存')));
  assert.throws(() => P.serializeDocument(out.root), /解析错误/);
});

test('缺少uuid可生成，重复uuid后续节点重新生成', () => {
  const meta = { ...META };
  const missing = `# 根\n\`\`\`vcsop\n${JSON.stringify({ schema: 2, title: '根', meta, journal: [], body: '' })}\n\`\`\`\n`;
  assert.equal(parsed(missing).root.id, UUID3);
  const r = parsed(doc(UUID1, '根', '', '\n' + heading(2, UUID1, '重复'))).root;
  assert.equal(r.children[0].id, UUID3); assert.notEqual(r.children[0].id, r.id); expectOk(r);
});

test('journal多条相对引用，去重且只在元数据中追加', () => {
  const body = '正文\n***\n结束';
  const r = parsed(doc(UUID1, '根', body, '', {}, ['prompt/.historylog/a.md'])).root;
  P.addJournal(r, './prompt/.historylog/a.md'); P.addJournal(r, 'prompt/.historylog/b.md');
  assert.deepEqual(r.journal, ['prompt/.historylog/a.md', 'prompt/.historylog/b.md']);
  assert.equal(r.body, body);
  const out = P.serializeDocument(r); assert.ok(out.includes('prompt/.historylog/b.md'));
  assert.ok(out.endsWith('\n正文\n***\n结束\n'));
  assert.throws(() => P.addJournal(r, '/tmp/a.md')); assert.throws(() => P.addJournal(r, 'prompt/../../a.md'));
});

test('文本级appendJournal保留正文格式，重复追加幂等', () => {
  const original = doc(UUID1, '根', '```md\n# 原正文\n```');
  const once = P.appendJournal(original, ['prompt/.historylog/x.md']);
  const twice = P.appendJournal(once, ['prompt/.historylog/x.md']);
  assert.equal(once, twice); assert.equal(parsed(once).root.body, parsed(original).root.body);
  assert.equal(P.appendJournal(original, 'prompt/.historylog/x.md', { id: UUID1 }), once);
  assert.throws(() => P.appendJournal(original, ['prompt/x.md'], { id: UUID2 }), /未找到/);
  assert.throws(() => P.appendJournal('# bad', ['prompt/x.md']), /未找到/);
});

test('往返幂等：固定字段顺序、LF、2空格JSON、单尾换行', () => {
  const r = parsed(doc(UUID1, '根', '', '\n' + heading(2, UUID2, '子', '正文'))).root;
  const out = P.serializeDocument(r);
  assert.equal(P.serializeDocument(parsed(out).root), out); assert.ok(out.endsWith('\n'));
  assert.ok(!out.endsWith('\n\n')); assert.ok(out.includes('\n  "schema": 2,')); assert.ok(out.includes('\n  "meta": {'));
  const json = JSON.parse(out.split('```vcsop\n')[1].split('\n```')[0]);
  assert.deepEqual(Object.keys(json), ['schema', 'id', 'title', 'meta', 'journal', 'body']);
  assert.deepEqual(Object.keys(json.meta), ['type', 'priority', 'status', 'module', 'estDays', 'mainline', 'created']);
});

test('NFC规范化、CRLF转LF、去正文首尾空行', () => {
  const r = parsed('\uFEFF' + doc(UUID1, 'e\u0301', '\n\n正文\n\n').replace(/\n/g, '\r\n') + '\r\n').root;
  assert.equal(r.title, 'é'); assert.equal(r.body, '正文');
  const out = P.serializeDocument(r); assert.ok(!out.includes('\r')); assert.equal(out, doc(UUID1, 'é', '正文'));
});

test('空正文没有旧模板，序列化不会新增goal/***', () => {
  for (const type of ['R', 'F', 'P']) {
    const r = parsed(doc(UUID1, '根', '', '', { type })).root;
    const out = P.serializeDocument(r); assert.ok(!out.includes('goal & principle')); assert.ok(!out.includes('***'));
    assert.equal(r.body, ''); expectOk(r);
  }
});

test('中文、emoji与超长正文不截断', () => {
  const body = '中文📝\n' + '长行内容-'.repeat(12000) + '\n|表|格|';
  const r = parsed(doc(UUID1, '中文📝', body)).root;
  assert.equal(r.body, body); assert.equal(parsed(P.serializeDocument(r)).root.body, body);
});

test('不支持的深度不能截断保存', () => {
  let n = { id: UUID1, title: '根', meta: META, journal: [], body: '' };
  let cur = n;
  for (let i = 0; i < 6; i++) {
    const child = { id: '22222222-2222-4222-8222-' + '2'.repeat(11) + i, title: '子', meta: META, journal: [], body: '' };
    cur.children = [child]; cur = child;
  }
  assert.throws(() => P.serializeDocument(n), /超过 6 级/);
});

test('强校验重复uuid、缺uuid、非法状态与journal数组', () => {
  const base = { id: UUID1, title: '根', meta: META, journal: [], body: '', children: [] };
  assert.equal(P.validateNodeV2(base).ok, true);
  assert.equal(P.validateNodeV2({ ...base, id: '' }).ok, false);
  assert.equal(P.validateNodeV2({ ...base, meta: { ...META, status: 'bad' } }).ok, false);
  assert.equal(P.validateNodeV2({ ...base, journal: 'old' }).ok, false);
  assert.equal(P.validateNodeV2({ ...base, children: [{ ...base }] }).ok, false);
});

test('空文档拒绝解析；未知元数据字段不参与结构化真源', () => {
  assert.throws(() => P.parseDocument(' \n'), /为空/);
  const forged = { schema: 2, id: UUID1, title: '根', meta: Object.assign({}, META, { nodeInfo: '伪造全文', unknown: 1 }), journal: [], body: '' };
  const md = '# 根\n```vcsop\n' + JSON.stringify(forged, null, 2) + '\n```\n';
  const r = parsed(md).root; assert.equal(r.nodeInfo.includes('伪造全文'), false); assert.equal(r.unknown, undefined);
  assert.equal(P.serializeDocument(r).includes('伪造全文'), false);
});

test('正文原样保留~~~围栏中的未闭合代码，不识别围栏内vcsop', () => {
  const body = '~~~\n```vcsop\n{"schema":1}\n```\n# 非标题\n~~~';
  const r = parsed(doc(UUID1, '根', body)).root; assert.equal(r.children.length, 0); assert.equal(r.body, body);
});

test('appendJournal坏JSON拒绝改写，原字符串不丢', () => {
  const md = '# 根\n```vcsop\n{bad\n```\n#正文';
  assert.throws(() => P.appendJournal(md, ['prompt/x.md']), /拒绝修改/);
  assert.equal(md, '# 根\n```vcsop\n{bad\n```\n#正文');
});

test('规范化嵌套子节点返回真实node，不保留包装对象', () => {
  const source = { id: UUID1, title: '根', body: '正文', meta: META,
    children: [{ id: UUID2, title: '子', body: '', meta: META }] };
  const n = P.normalizeNodeV2(source).node;
  assert.equal(n.children[0].id, UUID2);
  assert.equal(n.children[0].node, undefined);
  assert.deepEqual(P.parseDocument(P.serializeDocument(n)).root.children.map(c => c.id), [UUID2]);
});

test('节点运行时字段优先于旧JSON视图，Type/Status/Module修改同步保存', () => {
  const n = parsed(doc(UUID1, '根', '正文')).root;
  n.type = 'P'; n.status = 'D'; n.module = '新模块'; n.title = '新标题'; n.body = n.request = '新正文';
  const view = JSON.parse(P.serializeNodeV2(n));
  assert.equal(view.meta.type, 'P'); assert.equal(view.meta.status, 'D');
  assert.equal(view.meta.module, '新模块'); assert.equal(view.title, '新标题'); assert.equal(view.body, '新正文');
  const out = P.serializeDocument(n);
  assert.equal(P.parseDocument(out).root.body, '新正文');
  assert.equal(JSON.parse(P.parseDocument(out).root.meta).meta.type, 'P');
});

test('任何子节点坏JSON保留完整原文（CRLF、尾部空行、BOM除外）', () => {
  const md = '\uFEFF# 根\r\n```vcsop\r\n{"schema":2,"title":"根"}\r\n```\r\n正文\r\n\r\n## 子\r\n```vcsop\r\n{bad\r\n```\r\n原样\r\n\r\n';
  const r = parsed(md).root;
  assert.equal(r.children[0].raw, md.slice(1));
  assert.equal((r.parseError || []).length, 0);
  assert.throws(() => P.serializeDocument(r), /解析错误/);
});

test('封闭式ATX标题规范化后幂等，保留正文引用块全部内容', () => {
  const md = '# 根 ##\n```vcsop\n' + JSON.stringify({ schema: 2, id: UUID1, title: '根', meta: META, journal: [], body: '' }) + '\n```\n\n> 引用\n>\n> ```\n> # 引用内代码\n> ```\n\n普通正文\n***\n结束';
  const r = parsed(md).root;
  assert.equal(r.title, '根');
  assert.equal(r.body, '> 引用\n>\n> ```\n> # 引用内代码\n> ```\n\n普通正文\n***\n结束');
  assert.equal(P.serializeDocument(r), doc(UUID1, '根', r.body));
  assert.equal(P.serializeDocument(parsed(P.serializeDocument(r)).root), P.serializeDocument(r));
});

test('共享元数据扫描器跳过正文嵌套vcsop，返回正确JSON与围栏行范围', () => {
  const body = '```md\n```vcsop\n{"schema":1,"journal":["prompt/fake.md"]}\n```\n# 假标题\n```\n\n~~~\n```vcsop\n{"schema":2}\n```\n~~~';
  const md = doc(UUID1, '根', body);
  const blocks = P.scanMetadataBlocks(md);
  assert.equal(blocks.length, 1);
  assert.equal(JSON.parse(blocks[0].json).id, UUID1);
  assert.equal(md.split('\n')[blocks[0].start], '```vcsop');
  assert.equal(md.split('\n')[blocks[0].jsonStart].charAt(0), '{');
  assert.equal(md.split('\n')[blocks[0].jsonEnd - 1].charAt(0), '}');
  assert.equal(P.scanMetadataBlocks('~~~md\n```vcsop\n{}\n```\n~~~').length, 0);
});

test('共享元数据扫描器标记未闭合围栏，不继续扫描后续伪造块', () => {
  const blocks = P.scanMetadataBlocks('# 根\n```vcsop\n{bad\n# 后文\n```vcsop\n{}\n```');
  assert.equal(blocks.length, 1);
  assert.ok(blocks[0].error.includes('未闭合'));
  assert.equal(blocks[0].json, undefined);
});

test('严格校验拒绝类型错误、大小写重复uuid与旧journal文本', () => {
  const base = { id: UUID1, title: '根', meta: META, journal: [], body: '' };
  assert.equal(P.validateNodeV2({ ...base, meta: { ...META, module: 42 } }).ok, false);
  assert.equal(JSON.parse(P.serializeNodeV2({ ...base, meta: { ...META, tags: [42] } })).meta.tags, undefined); // 旧文件 meta.tags 忽略，不再写回
  assert.equal(P.validateNodeV2({ ...base, journal: 'prompt/a.md' }).ok, false);
  assert.equal(P.validateNodeV2({ ...base, journal: null, aiTaskJournal: 'prompt/a.md' }).ok, false);
  assert.equal(P.validateNodeV2({ ...base, children: [{ ...base, id: UUID1.toUpperCase() }] }).ok, false);
  assert.equal(P.normalizeNodeV2(base).node.id, UUID1.toLowerCase());
  assert.equal(P.validateNodeV2({ ...base, title: '   ' }).ok, false);
  assert.equal(P.validateNodeV2({ ...base, title: '根 ##' }).ok, false);
  assert.equal(P.normalizeNodeV2({ ...base, title: '  标题  ' }).node.title, '标题');
});

test('正文可含裸ATX标题（节点标题必须后跟vcsop块）；保留vcsop围栏仍拒绝', () => {
  const n = { id: UUID1, title: '根', meta: META, journal: [], body: '# a\n\n## test\n\n~~这首歌什么～～' };
  const md = P.serializeDocument(n);
  const back = P.parseDocument(md).root;
  assert.equal(back.body, n.body);
  assert.equal(back.children.length, 0);
  assert.throws(() => P.serializeDocument({ ...n, body: '```vcsop\n{}\n```' }), /正文含未围栏的 vcsop/);
  n.body = '```md\n# 示例标题\n```vcsop\n{}\n```\n```';
  assert.equal(P.parseDocument(P.serializeDocument(n)).root.body, n.body);
  // 没有 vcsop 块的“标题”行只是正文，不会产生子节点
  const doc = '# 根\n\n```vcsop\n' + JSON.stringify({ schema: 2, id: UUID1, title: '根', meta: META, journal: [] }) + '\n```\n\n## 只是正文标题\n\n内容';
  const r = P.parseDocument(doc).root;
  assert.equal(r.children.length, 0);
  assert.equal(r.body, '## 只是正文标题\n\n内容');
});

test('缺根标题与缺元数据完整保留尾部LF，根缺uuid+子缺uuid生成不冲突', () => {
  const raw = '正文\n\n';
  const bad = parsed(raw).root;
  assert.equal(bad.raw, raw);
  const missing = '# 根\n```vcsop\n{"schema":2,"title":"根"}\n```\n## 子\n```vcsop\n{"schema":2,"title":"子"}\n```';
  let calls = 0;
  const ids = [UUID3, UUID3, UUID2];
  const r = P.parseDocument(missing, { generateId: () => ids[calls++] }).root;
  assert.equal(r.id, UUID3);
  assert.notEqual(r.children[0].id, r.id);
  expectOk(r);
  assert.equal(P.parseDocument(P.serializeDocument(r)).root.children.length, 1);
});

test('固定生成器碰撞时拒绝重复id，不写出损坏文档', () => {
  const source = { title: '根', meta: META, body: '', children: [{ title: '子', meta: META, body: '' }] };
  assert.throws(() => P.serializeDocument(source, { generateId: () => UUID3 }), /uuid 重复/);
});

test('文件正文是唯一正文来源，JSON body不一致警告而非静默覆盖', () => {
  const md = doc(UUID1, '根', '真实正文').replace('"body": "真实正文"', '"body": "旧正文"');
  const out = parsed(md);
  assert.equal(out.root.body, '真实正文');
  assert.ok(out.warnings.some(w => w.includes('以文件正文为准')));
  assert.equal(P.serializeDocument(out.root), doc(UUID1, '根', '真实正文'));
  // JSON body 非字符串：按 v2 设计保留原文并记 parseError（禁止保存），不抛异常
  const bad = parsed(doc(UUID1, '根', '正文').replace('"body": "正文"', '"body": 42'));
  assert.ok((bad.root.parseError || []).length);
  assert.match(bad.root.parseError.join('；'), /body 必须是字符串/);
  assert.equal(P.validateNodeV2(bad.root).ok, false);
  assert.throws(() => P.serializeDocument(bad.root), /解析错误/);
});
