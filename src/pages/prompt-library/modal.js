// Modal ownership and exact original save/rename sequencing.
// 2026-12-18：模板作用域/支持模型改为配置化（promptTemplateConfig.json），模型由文本框改为多选 pills；
// 必填：模板名称 + 模板类型；组内排序号自动生成（拖拽后按顺序重排，见 render.js）。
import { S } from './state.js';
import { escapeHtml, now, showToast, notifyLibraryUpdated } from './utils.js';
import { renameTemplate, saveLibrary, saveTemplate, fetchTemplateText, loadSources } from './api.js';
import { renderLibrary, libSourceOf, libSourceLabel } from './render.js';
import { normalizeDeckRole, templateFilePath, normalizeFragmentKind } from '../../core/deckRole.js';

const importModal = document.getElementById('importModal');
const fileInput = document.getElementById('fileInput');
const fileNameDisplay = document.getElementById('fileNameDisplay');
const modalClose = document.getElementById('modalClose');
const modalSave = document.getElementById('modalSave');
const modalCancel = document.getElementById('modalCancel');
const modalTitle = document.getElementById('modalTitle');
const mId = document.getElementById('mId');
const mTitle = document.getElementById('mTitle');
const mVerMajor = document.getElementById('mVerMajor');
const mVerMinor = document.getElementById('mVerMinor');
const mVerPatch = document.getElementById('mVerPatch');
const mType = document.getElementById('mType');
const mTags = document.getElementById('mTags');
const mScope = document.getElementById('mScope');
const mDesc = document.getElementById('mDesc');
const mModel = document.getElementById('mModel');
const mContent = document.getElementById('mContent');
const mOrder = document.getElementById('mOrder');
const mEnabled = document.getElementById('mEnabled');
const mFavorite = document.getElementById('mFavorite');
const mAuthor = document.getElementById('mAuthor');
const mUpdated = document.getElementById('mUpdated');
const mDeckRole = document.getElementById('mDeckRole');
const mFragmentKindRow = document.getElementById('mFragmentKindRow');
const mFragmentKind = document.getElementById('mFragmentKind');
const mFragmentSourceRow = document.getElementById('mFragmentSourceRow');
const mSourcePreview = document.getElementById('mSourcePreview');
const mFragmentVars = document.getElementById('mFragmentVars');
const mBuiltinCompare = document.getElementById('mBuiltinCompare');
const mBuiltinState = document.getElementById('mBuiltinState');
const mBuiltinView = document.getElementById('mBuiltinView');
const mBuiltinDiff = document.getElementById('mBuiltinDiff');
const mBuiltinRestore = document.getElementById('mBuiltinRestore');
const mBuiltinPreview = document.getElementById('mBuiltinPreview');
// 2026-12-24 D4-A：模板来源（只读，按文件推断）
const mSourceRow = document.getElementById('mSourceRow');
const mSourceValue = document.getElementById('mSourceValue');
const mSourceHint = document.getElementById('mSourceHint');
const SOURCE_HINT = {
  builtin: '与内置种子库一致；修改标题 / 类型 / Deck 用途 / 正文后会变为“内置·已修改”。',
  'builtin-modified': '内置模板，内容已有修改（对比内置种子库）。',
  custom: '内置种子库中没有该模板。'
};
function renderSource(template) {
  if (!mSourceRow) return;
  mSourceRow.hidden = !S.isEditMode;
  if (!S.isEditMode || !mSourceValue) return;
  const src = libSourceOf(template);
  mSourceValue.className = 'card-deck-role card-source' + (src ? ' source-' + src : '');
  mSourceValue.textContent = src ? libSourceLabel(src) : '未识别';
  mSourceHint.textContent = SOURCE_HINT[src] || '来源按文件自动推断，不可手工编辑；可在 设置 → 配置 → Library分组&标签 → 模板来源 中改名与排序。';
}

// P2b：片段模板的“片段类型 + 只读原文 + 可用变量”。原文只读，不在 Library 内编辑正文。
// P3-6：内置对照——同 ID 片段与内置默认比较（一致/本地修改/无内置），可查看内置原文、恢复内置内容。
let previewToken = 0;
let currentFragmentTemplate = null;
let currentLocalText = '';
function builtinFor(template) {
  const Dd = globalThis.VCSOPDeck;
  return template && Dd && Dd.fragmentBuiltinById ? Dd.fragmentBuiltinById(template.promptTemplateID) : null;
}
// 2026-12-24 P2b 10.7：逐行差异（简单 LCS；文件很小）。- 当前内容，+ 内置新版。
function lineDiffHtml(a, b) {
  const A = String(a || '').replace(/\r\n/g, '\n').replace(/\s+$/, '').split('\n');
  const B = String(b || '').replace(/\r\n/g, '\n').replace(/\s+$/, '').split('\n');
  const n = A.length, m = B.length;
  if (n * m > 250000) return escapeHtml('（文件较大，不做逐行比较）\n- 当前内容\n' + A.join('\n') + '\n\n+ 内置新版\n' + B.join('\n'));
  const dp = [];
  for (let i = 0; i <= n; i++) dp.push(new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { out.push('<span class="lib-diff-same">  ' + escapeHtml(A[i]) + '</span>'); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push('<span class="lib-diff-del">- ' + escapeHtml(A[i]) + '</span>'); i++; }
    else { out.push('<span class="lib-diff-add">+ ' + escapeHtml(B[j]) + '</span>'); j++; }
  }
  while (i < n) { out.push('<span class="lib-diff-del">- ' + escapeHtml(A[i++]) + '</span>'); }
  while (j < m) { out.push('<span class="lib-diff-add">+ ' + escapeHtml(B[j++]) + '</span>'); }
  return out.join('\n');
}
function hideBuiltinPreview() {
  if (mBuiltinPreview) { mBuiltinPreview.hidden = true; mBuiltinPreview.textContent = ''; }
  if (mBuiltinView) mBuiltinView.textContent = '查看内置原文';
  if (mBuiltinDiff) mBuiltinDiff.textContent = '查看差异';
}
function renderBuiltinCompare(template, sourceText) {
  const Dd = globalThis.VCSOPDeck;
  const b = builtinFor(template);
  currentFragmentTemplate = b ? template : null;
  currentLocalText = sourceText || '';
  hideBuiltinPreview();
  if (!mBuiltinCompare) return;
  if (!b) { mBuiltinState.textContent = '内置对照：无（用户自建片段，不会被内置升级覆盖）'; mBuiltinView.hidden = true; if (mBuiltinDiff) mBuiltinDiff.hidden = true; mBuiltinRestore.hidden = true; return; }
  // 服务端按 seed.json 台账判断：same 一致 / outdated 未改动的旧版=有新版可用 / modified 用户修改
  const up = (S.updates && S.updates[template.promptTemplateID]) || null;
  let state = up && up.state ? up.state : '';
  if (!state) { const s = Dd && Dd.fragmentBuiltinState ? Dd.fragmentBuiltinState({ id: b.id, content: currentLocalText }) : ''; state = s === 'builtin' ? 'outdated' : (s || 'same'); }
  const shippedV = (up && up.shippedVersion) || (Dd.versionText(b.version) || '1.0.0');
  const oldV = (up && up.recordedVersion) || '';
  const newerForModified = state === 'modified' && oldV && oldV !== shippedV;
  const same = state === 'same';
  let text = '内置对照：';
  if (same) text += '与内置默认一致（内置 v' + shippedV + '）';
  else if (state === 'outdated') text += '有新版可用（内置 v' + shippedV + '；本机仍为首次补入的' + (oldV ? ' v' + oldV : '旧版') + '，不会被静默覆盖）';
  else text += '与内置默认不同（本地修改；生成时使用当前内容，不会被静默覆盖）' + (newerForModified ? '；内置有新版可用 v' + shippedV + '（本机基于 v' + oldV + '）' : '');
  mBuiltinState.textContent = text;
  mBuiltinState.className = state === 'outdated' ? 'lib-builtin-outdated' : same ? 'lib-builtin-same' : 'lib-builtin-modified';
  mBuiltinView.hidden = false;
  if (mBuiltinDiff) mBuiltinDiff.hidden = same;
  mBuiltinRestore.hidden = same;
}
function renderFragmentFields(template) {
  const isFragment = mDeckRole && mDeckRole.value === 'fragment';
  if (mFragmentKindRow) mFragmentKindRow.hidden = !isFragment;
  if (mFragmentSourceRow) mFragmentSourceRow.hidden = !isFragment;
  const token = ++previewToken;
  if (!isFragment) { if (mSourcePreview) mSourcePreview.textContent = ''; if (mFragmentVars) mFragmentVars.textContent = ''; currentFragmentTemplate = null; if (mBuiltinPreview) { mBuiltinPreview.hidden = true; } return; }
  if (mFragmentKind) mFragmentKind.value = normalizeFragmentKind(template && template.promptTemplateFragmentKind);
  const help = globalThis.VCSOPDeck && globalThis.VCSOPDeck.fragmentVariableHelp ? globalThis.VCSOPDeck.fragmentVariableHelp() : [];
  if (mFragmentVars) mFragmentVars.innerHTML = '<b>可用变量（Mustache 子集：变量 / #if / #each / 注释 / todo）：</b>' + help.map(h => '<div>' + escapeHtml(h) + '</div>').join('');
  if (mSourcePreview) mSourcePreview.textContent = '（读取中…）';
  const file = template && template.promptTemplateContent && template.promptTemplateContent.file;
  if (!file) { if (mSourcePreview) mSourcePreview.textContent = '（没有正文文件）'; renderBuiltinCompare(template, ''); return; }
  fetchTemplateText(file).then(text => { if (token === previewToken) { mSourcePreview.textContent = text; renderBuiltinCompare(template, text); } })
    .catch(e => { if (token === previewToken) mSourcePreview.textContent = '（读取失败：' + e.message + '）'; });
}
mBuiltinView.addEventListener('click', function() {
  const b = builtinFor(currentFragmentTemplate);
  if (!b || !mBuiltinPreview) return;
  const wasView = mBuiltinView.textContent === '隐藏内置原文';
  hideBuiltinPreview();
  if (wasView) return;
  mBuiltinPreview.textContent = '# 内置默认：' + b.title + '\n' + b.file + '\n\n' + b.content + '\n';
  mBuiltinPreview.hidden = false;
  mBuiltinView.textContent = '隐藏内置原文';
});
if (mBuiltinDiff) mBuiltinDiff.addEventListener('click', function() {
  const b = builtinFor(currentFragmentTemplate);
  if (!b || !mBuiltinPreview) return;
  const wasDiff = mBuiltinDiff.textContent === '收起差异';
  hideBuiltinPreview();
  if (wasDiff) return;
  mBuiltinPreview.innerHTML = '<b>- 当前内容 → + 内置新版（' + escapeHtml(b.title) + '）</b>\n' + lineDiffHtml(currentLocalText, b.content);
  mBuiltinPreview.hidden = false;
  mBuiltinDiff.textContent = '收起差异';
});
mBuiltinRestore.addEventListener('click', function() {
  const t = currentFragmentTemplate, b = builtinFor(t);
  if (!t || !b) return;
  if (!globalThis.confirm || !globalThis.confirm('用内置默认内容覆盖片段「' + (t.promptTemplateTitle || b.id) + '」的正文文件？当前文件会先自动备份。')) return;
  const oldFile = String((t.promptTemplateContent || {}).file || '').replace(/\\/g, '/');
  const base = oldFile.split('/').pop();
  if (!base) { showToast('片段没有正文文件，无法恢复'); return; }
  mBuiltinRestore.disabled = true;
  saveTemplate(base, b.content + '\n', 'fragment').then(function(res) {
    if (!res || !res.success) throw new Error((res && res.error) || '未知错误');
    showToast('已恢复内置内容：' + b.title + '（旧文件已备份）', 5000);
    return loadSources().then(function() { renderSource(t); renderFragmentFields(t); renderLibrary(true); notifyLibraryUpdated(); });
  }).catch(function(e) { showToast('恢复内置失败：' + e.message, 5000); })
    .finally(function() { mBuiltinRestore.disabled = false; });
});

const DEFAULT_SCOPES = [
  { id: 'Global', promptTemplateScopeName: 'Global' },
  { id: 'Project', promptTemplateScopeName: 'Project' },
  { id: 'Task', promptTemplateScopeName: 'Task' }
];

function getScopeOptions() {
  var list = (S.config && Array.isArray(S.config.promptTemplateScope)) ? S.config.promptTemplateScope : [];
  if (!list.length) list = DEFAULT_SCOPES;
  return list;
}

// 模型：配置中的模型 + 库中已有模型（去重，保持配置顺序在前）
function getModelOptions() {
  var out = [];
  var seen = {};
  var add = function(id, name) {
    var k = String(id || '').trim();
    if (!k || seen[k]) return;
    seen[k] = 1;
    out.push({ id: k, promptTemplateModelName: name || k });
  };
  if (S.config && Array.isArray(S.config.promptTemplateModel)) {
    S.config.promptTemplateModel.forEach(function(m) { add(m.id, m.promptTemplateModelName || m.id); });
  }
  ((S.library && S.library.template) || []).forEach(function(t) {
    (Array.isArray(t.promptTemplateModel) ? t.promptTemplateModel : []).forEach(function(m) { add(m, m); });
  });
  return out;
}

export function initializeModalOptions() {
  // Init modal form options
  mType.innerHTML = '';
  if (S.config && S.config.promptTemplateType && Array.isArray(S.config.promptTemplateType)) {
    S.config.promptTemplateType.forEach(function(t) {
      var opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.promptTemplateTypeName || t.id;
      mType.appendChild(opt);
    });
  }
  // 作用域：配置优先，回退 Global/Project/Task；保留当前已选值（库中旧值不在配置里时也可见）
  var curScope = mScope.value;
  var scopes = getScopeOptions();
  mScope.innerHTML = '';
  var seenScope = {};
  scopes.forEach(function(s) {
    var opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = s.promptTemplateScopeName || s.id;
    mScope.appendChild(opt);
    seenScope[s.id] = 1;
  });
  if (curScope && !seenScope[curScope]) {
    var opt2 = document.createElement('option');
    opt2.value = curScope;
    opt2.textContent = curScope;
    mScope.appendChild(opt2);
  }
  if (curScope) mScope.value = curScope;
  // 始终重建（配置中标签被删光时清空旧 pills，避免显示过期值）
  buildMultiSelect(mTags, (S.config && Array.isArray(S.config.promptTemplateTags)) ? S.config.promptTemplateTags : []);
  buildMultiSelect(mModel, getModelOptions());
}

// File input - import md file
fileInput.addEventListener('change', function(e) {
  var file = e.target.files[0];
  if (!file) return;
  if (!S.config) {
    showToast('配置加载失败，请刷新页面重试');
    return;
  }
  fileNameDisplay.textContent = file.name;
  S.currentMdContent = '';
  var reader = new FileReader();
  reader.onload = function(evt) {
    S.currentMdContent = evt.target.result;
    openImportModal(file.name);
    // Reset input so same file can be selected again
    fileInput.value = '';
  };
  reader.onerror = function() {
    showToast('文件读取失败');
    fileInput.value = '';
  };
  reader.readAsText(file);
});

// 组内下一个排序号 = 同类型模板的最大值 + 1
function nextOrderForType(type) {
  var max = 0;
  ((S.library && S.library.template) || []).forEach(function(t) {
    if ((t.promptTemplateType || '') !== (type || '')) return;
    var o = parseInt(t.promptTemplateTypeOrder, 10) || 0;
    if (o > max) max = o;
  });
  return max + 1;
}

export function openImportModal(fileName) {
  modalTitle.textContent = 'Prompt模板元数据';
  modalSave.textContent = '保存并导入';
  S.isEditMode = false;
  S.editTemplateId = null;
  mId.value = generateNextId();
  mTitle.value = '';
  mVerMajor.value = 1; mVerMinor.value = 0; mVerPatch.value = 0;
  mType.value = (S.config && S.config.promptTemplateType && S.config.promptTemplateType[0]) ? S.config.promptTemplateType[0].id : '';
  clearMultiSelect(mTags);
  clearMultiSelect(mModel);
  mScope.value = 'Global';
  if (!mScope.value && mScope.options.length) mScope.value = mScope.options[0].value;
  mDesc.value = '';
  mContent.value = '';
  mOrder.value = nextOrderForType(mType.value);
  mEnabled.checked = true;
  mFavorite.checked = false;
  mAuthor.value = '';
  if (mDeckRole) mDeckRole.value = 'general';
  renderFragmentFields(null);
  renderSource(null);
  mUpdated.value = now();
  importModal.style.display = 'flex';
}

export function openEditModal(template) {
  modalTitle.textContent = '编辑模板';
  modalSave.textContent = '保存';
  S.isEditMode = true;
  S.editTemplateId = template.promptTemplateID;
  mId.value = template.promptTemplateID;
  mTitle.value = template.promptTemplateTitle || '';
  mVerMajor.value = (template.promptTemplateVersion && template.promptTemplateVersion.major) || 1;
  mVerMinor.value = (template.promptTemplateVersion && template.promptTemplateVersion.minor) || 0;
  mVerPatch.value = (template.promptTemplateVersion && template.promptTemplateVersion.patch) || 0;
  mType.value = template.promptTemplateType || '';
  setMultiSelect(mTags, template.promptTemplateTags || []);
  // 库中的模型若不在配置里，补进 pills，避免编辑时被丢弃
  var modelValues = Array.isArray(template.promptTemplateModel) ? template.promptTemplateModel : [];
  var known = {};
  mModel.querySelectorAll('.tag-pill').forEach(function(p) { known[p.getAttribute('data-value')] = 1; });
  var missing = modelValues.filter(function(m) { return !known[m]; });
  if (missing.length) {
    var opts = getModelOptions().concat(missing.map(function(m) { return { id: m, promptTemplateModelName: m }; }));
    buildMultiSelect(mModel, opts);
  }
  setMultiSelect(mModel, modelValues);
  // 作用域不在配置中时补一个选项
  var sc = template.promptTemplateScope || 'Global';
  var has = false;
  mScope.querySelectorAll('option').forEach(function(o) { if (o.value === sc) has = true; });
  if (!has) {
    var opt = document.createElement('option');
    opt.value = sc; opt.textContent = sc;
    mScope.appendChild(opt);
  }
  mScope.value = sc;
  mDesc.value = template.promptTemplateDescription || '';
  mContent.value = (template.promptTemplateContent && template.promptTemplateContent.file) || '';
  mOrder.value = template.promptTemplateTypeOrder || 1;
  mEnabled.checked = template.promptTemplateEnabled !== false;
  mFavorite.checked = template.promptTemplateFavorite === true;
  mAuthor.value = (template.promptTemplateMetadata && template.promptTemplateMetadata.promptTemplateAuthor) || '';
  if (mDeckRole) mDeckRole.value = normalizeDeckRole(template);
  renderFragmentFields(template);
  renderSource(template);
  mUpdated.value = now();
  importModal.style.display = 'flex';
}

mDeckRole.addEventListener('change', function() {
  const isEdit = S.isEditMode && S.library && (S.library.template || []).find(t => t.promptTemplateID === S.editTemplateId);
  renderFragmentFields(isEdit || null);
});

// 导入模式切换类型时，自动更新排序号
mType.addEventListener('change', function() {
  if (!S.isEditMode) mOrder.value = nextOrderForType(mType.value);
});

function closeModal() {
  importModal.style.display = 'none';
  fileInput.value = '';
  S.currentMdContent = '';
}
modalClose.addEventListener('click', closeModal);
modalCancel.addEventListener('click', closeModal);
importModal.addEventListener('click', function(e) {
  if (e.target === importModal) closeModal();
});

// 与 server.js 的 sanitizeName 保持一致：非法字符替换为 -，去首尾点和空格，
// Windows 保留名加 _，超长截断，空名给默认值
function sanitizeTitleForFile(name) {
  var s = String(name || '').replace(/[\x00-\x1f\x7f\/\\:*?"<>|]/g, '-');
  s = s.replace(/^[.\s]+/, '').replace(/[.\s]+$/, '');
  if (!s) s = 'untitled-' + now().slice(0, 10).replace(/-/g, '');
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(s)) s = s.replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?=\.|$)/i, '$1_');
  if (s.length > 120) s = s.slice(0, 120);
  return s;
}

// 非负整数校验：非法返回 null
function parseIntNonNeg(el) {
  var v = String(el.value || '').trim();
  if (v === '') return 0;
  if (!/^\d+$/.test(v)) return null;
  return parseInt(v, 10);
}

modalSave.addEventListener('click', function() {
  var title = mTitle.value.trim();
  if (!title) { showToast('模板名称不能为空'); mTitle.focus(); return; }
  var type = mType.value;
  if (!type) { showToast('请选择模板类型'); mType.focus(); return; }
  var major = parseIntNonNeg(mVerMajor);
  var minor = parseIntNonNeg(mVerMinor);
  var patch = parseIntNonNeg(mVerPatch);
  if (major === null || minor === null || patch === null) { showToast('版本号只能填非负整数'); return; }
  var versionStr = major + '.' + minor + '.' + patch;
  var dateStr = now().slice(0, 10).replace(/-/g, '');
  var fileName = sanitizeTitleForFile(title) + '-' + versionStr + '-' + dateStr + '.md';
  var deckRole = normalizeDeckRole(mDeckRole ? mDeckRole.value : 'general');
  var templateObj = {
    promptTemplateID: mId.value,
    promptTemplateTitle: title,
    promptTemplateVersion: { major: major, minor: minor, patch: patch },
    promptTemplateType: type,
    promptTemplateDeckRole: deckRole,
    promptTemplateTags: getMultiSelectValues(mTags),
    promptTemplateScope: mScope.value,
    promptTemplateDescription: mDesc.value.trim(),
    promptTemplateModel: getMultiSelectValues(mModel),
    promptTemplateContent: { file: templateFilePath(deckRole, fileName) },
    promptTemplateTypeOrder: parseInt(mOrder.value, 10) || nextOrderForType(type),
    promptTemplateEnabled: mEnabled.checked,
    promptTemplateFavorite: mFavorite.checked,
    promptTemplateMetadata: {
      promptTemplateAuthor: mAuthor.value.trim(),
      promptTemplateUpdatedTime: now()
    }
  };
  if (deckRole === 'fragment') templateObj.promptTemplateFragmentKind = normalizeFragmentKind(mFragmentKind ? mFragmentKind.value : '');
  else delete templateObj.promptTemplateFragmentKind;
  // A5 D-04：编辑时保留原 file；标题/版本/日期变化时先重命名模板文件，再写库。
  // 重命名失败（如目标已存在 409）时中止，库与文件都不改。
  var renamePromise = Promise.resolve(null);
  if (S.isEditMode) {
    var idx = S.library.template.findIndex(function(t) { return t.promptTemplateID === S.editTemplateId; });
    if (idx !== -1) {
      var oldFile = String((S.library.template[idx].promptTemplateContent || {}).file || '');
      var oldBase = oldFile.split('/').pop();
      if (oldBase && (oldBase !== fileName || oldFile !== templateFilePath(deckRole, fileName))) {
        renamePromise = renameTemplate(oldFile, fileName, deckRole);
      }
      renamePromise = renamePromise.then(function() { S.library.template[idx] = templateObj; });
    }
  } else {
    S.library.template.push(templateObj);
  }
  renamePromise.then(function() {
    return saveLibrary(S.library);
  }).then(function(libRes) {
    if (!S.isEditMode && S.currentMdContent) {
      return saveTemplate(fileName, S.currentMdContent, deckRole).then(function(tplRes) {
        if (!libRes || !libRes.success || !tplRes || !tplRes.success) {
          throw new Error((libRes && libRes.error) || (tplRes && tplRes.error) || '未知错误');
        }
        return libRes;
      });
    }
    if (!libRes || !libRes.success) throw new Error((libRes && libRes.error) || '未知错误');
    return libRes;
  }).then(function() {
    showToast(S.isEditMode ? '模板更新成功' : 'PromptTemplate上传、保存、导入成功');
    closeModal();
    fileNameDisplay.textContent = '';
    // 2026-12-24：保存后来源可能从“内置”变为“内置·已修改”，重新推断
    return loadSources().then(function() { renderLibrary(); notifyLibraryUpdated(); });
  }).catch(function(err) {
    showToast('保存失败: ' + err.message);
  });
});

// Tag/model selector helpers
function buildMultiSelect(container, options) {
  container.innerHTML = '';
  options.forEach(function(opt) {
    var pill = document.createElement('span');
    pill.className = 'tag-pill';
    pill.setAttribute('data-value', opt.id);
    pill.title = opt.promptTemplateTagName || opt.promptTemplateModelName || opt.id;
    pill.innerHTML = '<span class="check">&#10003;</span>' + escapeHtml(opt.promptTemplateTagName || opt.promptTemplateModelName || opt.id);
    pill.addEventListener('click', function() {
      pill.classList.toggle('active');
    });
    container.appendChild(pill);
  });
}
function clearMultiSelect(container) {
  var pills = container.querySelectorAll('.tag-pill');
  pills.forEach(function(pill) { pill.classList.remove('active'); });
}
function setMultiSelect(container, values) {
  var pills = container.querySelectorAll('.tag-pill');
  pills.forEach(function(pill) { pill.classList.toggle('active', values.indexOf(pill.getAttribute('data-value')) !== -1); });
}
function getMultiSelectValues(container) {
  var values = [];
  var pills = container.querySelectorAll('.tag-pill.active');
  pills.forEach(function(pill) { values.push(pill.getAttribute('data-value')); });
  return values;
}
function generateNextId() {
  var max = 0;
  S.library.template.forEach(function(t) {
    var match = t.promptTemplateID.match(/^p-(\d+)$/);
    if (match) {
      var n = parseInt(match[1]);
      if (n > max) max = n;
    }
  });
  return 'p-' + (max + 1);
}
