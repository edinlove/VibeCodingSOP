// 2026-12-25 阶段 C（Slide）：模板目录与渲染器分发（CommonJS，Node 端使用）。
// 6 个专用渲染器 + 通用渲染器（其余 html-ppt 模板）+ PKU 红（编译为 data/slides.json 后由 deck-stage.js 渲染）。
(function () {
  'use strict';
  const fs = require('fs');
  const path = require('path');
  const DEDICATED = ['tech-sharing', 'weekly-report', 'course-module', 'presenter-mode-reveal', 'editorial-monocle', 'knowledge-arch-blueprint'];
  const NAMES = {
    'tech-sharing': '技术分享', 'weekly-report': '周报汇报', 'course-module': '课程模块', 'presenter-mode-reveal': '演示者模式',
    'editorial-monocle': '编辑杂志', 'knowledge-arch-blueprint': '知识架构蓝图', 'pku-red': 'PKU 红答辩',
    'dir-key-nav-minimal': '极简目录导航', 'graphify-dark-graph': '暗色图谱', 'hermes-cyber-terminal': '赛博终端',
    'obsidian-claude-gradient': 'Obsidian 渐变', 'pitch-deck': '路演', 'product-launch': '产品发布', 'swiss-grid': '瑞士网格',
    'testing-safety-alert': '测试安全告警', 'xhs-pastel-card': '小红书卡片', 'xhs-post': '小红书笔记', 'xhs-white-editorial': '白底杂志'
  };
  const ID_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;
  function vendorDir(opts) {
    const d = (opts && opts.vendorDir) || process.env.VCSOP_VENDOR_DIR || path.join(__dirname, '..', 'vendor', 'pku-ppt');
    return path.resolve(d);
  }
  // 内置模板清单：17 套 html-ppt（vendor/pku-ppt/templates/<id>/）+ PKU 红（vendor/pku-ppt/pku-red/）
  function listTemplates(opts) {
    const root = vendorDir(opts);
    const out = [];
    const tdir = path.join(root, 'templates');
    let ids = [];
    try { ids = fs.readdirSync(tdir).filter(function (n) { return fs.existsSync(path.join(tdir, n, 'style.css')); }).sort(); } catch (_) { ids = []; }
    ids.forEach(function (id) {
      let man = {};
      try { man = JSON.parse(fs.readFileSync(path.join(tdir, id, 'manifest.json'), 'utf8')); } catch (_) { man = {}; }
      out.push({ id: id, name: NAMES[id] || man.name || id, engine: 'html-ppt', renderer: DEDICATED.indexOf(id) >= 0 ? 'dedicated' : 'generic',
        group: DEDICATED.indexOf(id) >= 0 ? '推荐' : 'html-ppt', description: man.description || '', source: man.source || '' });
    });
    if (fs.existsSync(path.join(root, 'pku-red', 'index.html'))) {
      out.push({ id: 'pku-red', name: NAMES['pku-red'], engine: 'pku-red', renderer: 'pku-red', group: '推荐', description: '论文答辩 / 开题报告（已去掉校徽与校园照片）', source: 'pku-red-defense-ppt' });
    }
    return out;
  }
  function findTemplate(id, opts) { return listTemplates(opts).filter(function (t) { return t.id === id; })[0] || null; }
  // 返回 { html, files: {relpath: string|Buffer}, engine, bodyClass }
  function renderDeck(templateId, slide, options) {
    const tpl = findTemplate(templateId, options);
    if (!tpl) { const e = new Error('未知模板：' + templateId); e.status = 400; throw e; }
    const opts = Object.assign({}, options || {}, { templateId: templateId, bodyClass: 'tpl-' + templateId, name: tpl.name });
    const mod = require(path.join(__dirname, 'slide-render', (tpl.renderer === 'pku-red' ? 'pku-red' : tpl.renderer === 'dedicated' ? templateId : 'generic') + '.js'));
    const out = mod.render(slide, opts);
    if (typeof out === 'string') return { html: out, files: {}, engine: tpl.engine };
    return { html: String(out.html || ''), files: out.data || out.files || {}, engine: tpl.engine };
  }
  module.exports = { DEDICATED: DEDICATED, NAMES: NAMES, ID_RE: ID_RE, vendorDir: vendorDir, listTemplates: listTemplates, findTemplate: findTemplate, renderDeck: renderDeck };
})();
