// Modal ownership and exact original save/rename sequencing.
import { S } from './state.js';
import { escapeHtml, now, showToast, notifyLibraryUpdated } from './utils.js';
import { renameTemplate, saveLibrary, saveTemplate } from './api.js';
import { renderLibrary } from './render.js';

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
  if (S.config && S.config.promptTemplateTags && Array.isArray(S.config.promptTemplateTags)) {
    buildMultiSelect(mTags, S.config.promptTemplateTags);
  }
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
  mScope.value = 'Global';
  mDesc.value = '';
  mModel.value = '';
  mContent.value = '';
  mOrder.value = 1;
  mEnabled.checked = true;
  mFavorite.checked = false;
  mAuthor.value = '';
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
  mScope.value = template.promptTemplateScope || 'Global';
  mDesc.value = template.promptTemplateDescription || '';
  mModel.value = (template.promptTemplateModel || []).join(', ');
  mContent.value = (template.promptTemplateContent && template.promptTemplateContent.file) || '';
  mOrder.value = template.promptTemplateTypeOrder || 1;
  mEnabled.checked = template.promptTemplateEnabled !== false;
  mFavorite.checked = template.promptTemplateFavorite === true;
  mAuthor.value = (template.promptTemplateMetadata && template.promptTemplateMetadata.promptTemplateAuthor) || '';
  mUpdated.value = now();
  importModal.style.display = 'flex';
}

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

modalSave.addEventListener('click', function() {
  var title = mTitle.value.trim();
  if (!title) { showToast('模板名称不能为空'); return; }

  var major = parseInt(mVerMajor.value) || 0;
  var minor = parseInt(mVerMinor.value) || 0;
  var patch = parseInt(mVerPatch.value) || 0;
  var versionStr = major + '.' + minor + '.' + patch;
  var dateStr = now().slice(0, 10).replace(/-/g, '');
  var fileName = sanitizeTitleForFile(title) + '-' + versionStr + '-' + dateStr + '.md';

  var templateObj = {
    promptTemplateID: mId.value,
    promptTemplateTitle: title,
    promptTemplateVersion: { major: major, minor: minor, patch: patch },
    promptTemplateType: mType.value,
    promptTemplateTags: getMultiSelectValues(mTags),
    promptTemplateScope: mScope.value,
    promptTemplateDescription: mDesc.value.trim(),
    promptTemplateModel: mModel.value.split(',').map(function(s) { return s.trim(); }).filter(function(s) { return s; }),
    promptTemplateContent: { file: './prompt/template/' + fileName },
    promptTemplateTypeOrder: parseInt(mOrder.value) || 1,
    promptTemplateEnabled: mEnabled.checked,
    promptTemplateFavorite: mFavorite.checked,
    promptTemplateMetadata: {
      promptTemplateAuthor: mAuthor.value.trim(),
      promptTemplateUpdatedTime: now()
    }
  };

  // A5 D-04：编辑时保留原 file；标题/版本/日期变化时先重命名模板文件，再写库。
  // 重命名失败（如目标已存在 409）时中止，库与文件都不改。
  var renamePromise = Promise.resolve(null);
  if (S.isEditMode) {
    var idx = S.library.template.findIndex(function(t) { return t.promptTemplateID === S.editTemplateId; });
    if (idx !== -1) {
      var oldFile = String((S.library.template[idx].promptTemplateContent || {}).file || '').split('/').pop();
      if (oldFile && oldFile !== fileName) {
        renamePromise = renameTemplate(oldFile, fileName);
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
      return saveTemplate(fileName, S.currentMdContent).then(function(tplRes) {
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
    renderLibrary();
    notifyLibraryUpdated();
  }).catch(function(err) {
    showToast('保存失败: ' + err.message);
  });
});

// Tag selector helpers
function buildMultiSelect(container, options) {
  container.innerHTML = '';
  options.forEach(function(opt) {
    var pill = document.createElement('span');
    pill.className = 'tag-pill';
    pill.setAttribute('data-value', opt.id);
    pill.innerHTML = '<span class="check">&#10003;</span>' + escapeHtml(opt.promptTemplateTagName || opt.id);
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
  pills.forEach(function(pill) {
    pill.classList.toggle('active', values.indexOf(pill.getAttribute('data-value')) !== -1);
  });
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
