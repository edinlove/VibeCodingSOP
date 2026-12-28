#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const BEGIN = '<!-- BEGIN:CURRENT-BASELINE -->';
const END = '<!-- END:CURRENT-BASELINE -->';
const esc = s => String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
function baselineMarkdown(evidence, docs) {
  const t = evidence.tests || {};
  const pkg = evidence.package || {};
  const rows = [
    ['采集时间（Asia/Shanghai）', new Date(evidence.finishedAt || Date.now()).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }), '自动记录，不代表 Mac 实机'],
    ['Git HEAD', '`' + String(evidence.gitHead || '').slice(0, 7) + '`', '执行前工作区；本维护轮不提交'],
    ['用户源版本 / Obsidian manifest', pkg.sourceVersion + ' / ' + pkg.manifestVersion, pkg.sourceVersion === pkg.manifestVersion ? '一致' : '不一致，阻断'],
    ['VS Code 源标题 / 安装版本枚举', pkg.sourceTitle + ' / ' + pkg.sourceInstalledVersion, '源滞后由打包暂存同步，不手改'],
    ['Node / npm', evidence.environment.node + ' / ' + evidence.environment.npm, '最近验证环境，非最低要求'],
    ['当前全量测试', t.pass + '/' + t.total + '，失败 ' + t.fail + '，文件 ' + t.files, t.executed ? '执行退出码 ' + t.exitCode + '；日志 `' + t.log + '`' : '本轮未执行，不沿用旧结果'],
    ['当前 VSIX', pkg.vsixVersion + '，' + pkg.vsixEntries + ' 条目，' + Number(pkg.vsixBytes).toLocaleString('en-US') + ' B', 'SHA256 `' + pkg.vsixSha256 + '`'],
    ['VSIX 三宿主模块', (pkg.vsixModules || []).join('；'), '本轮只读源/包字节比较'],
    ['Obsidian 安装目录', pkg.obsidianFiles + ' 文件，' + Number(pkg.obsidianBytes).toLocaleString('en-US') + ' B', '只读核验，未替换'],
    ['隔离服务', evidence.http || '未执行', '独立端口 + tmp 数据根，不调用真实模型'],
    ['文档检查', docs ? '阻断 ' + docs.errors.length + '，警告 ' + docs.warnings.length + '，历史副本 ' + docs.history.files : '未执行', docs && docs.ok ? 'PASS；历史原文哈希已核对' : 'FAIL/未执行，不能写通过'],
    ['当前实现边界', 'Mac 实机未取得；真实模型未调用；发布包未重建', '冷启动证据 `tmp/docs-coldstart.json`；历史 `docs/HISTORY.md`']
  ];
  return BEGIN + '\n采集与验证结果来自本轮实际日志/只读包核验；未运行项保留未执行，不沿用上次成功结果。\n\n| 项目 | 实测值 | 边界/证据 |\n| --- | --- | --- |\n' + rows.map(r => '| ' + r.map(esc).join(' | ') + ' |').join('\n') + '\n' + END;
}
function updateBaseline(root, evidence, docs) {
  if (!docs || !docs.ok) throw new Error('文档质量检查未通过，拒绝写成功基线');
  const file = path.join(root, 'docs/MAINTENANCE.md');
  const s = fs.readFileSync(file, 'utf8');
  if (s.indexOf(BEGIN) < 0 || s.indexOf(END) < BEGIN) throw new Error('MAINTENANCE.md 缺少成对基线标记');
  const next = s.slice(0, s.indexOf(BEGIN)) + baselineMarkdown(evidence, docs) + s.slice(s.indexOf(END) + END.length);
  fs.writeFileSync(file, next, 'utf8');
  return next;
}
if (require.main === module) {
  try {
    const evidence = JSON.parse(fs.readFileSync(path.join(ROOT, 'tmp/docs-coldstart.json'), 'utf8'));
    const docs = JSON.parse(fs.readFileSync(path.join(ROOT, 'tmp/docs-quality.json'), 'utf8'));
    if (!docs.ok) throw new Error('文档质量检查未通过，拒绝写成功基线');
    updateBaseline(ROOT, evidence, docs);
    console.log('已更新 docs/MAINTENANCE.md 的 CURRENT-BASELINE 区块；手写章节未修改。');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
module.exports = { updateBaseline, baselineMarkdown, BEGIN, END };
