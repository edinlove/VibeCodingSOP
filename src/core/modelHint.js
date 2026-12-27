// 2026-12-27 第 8 轮批次 3（③ 输出物生成信息 M2）：Prompt 页与 DeckScript 页共用的“目标模型”下拉。
// VCSOP 不调用大模型，这里只记录“你打算把提示词交给哪个模型”，写进提示词里“附录 D：生成信息”的“指定模型”；
// 大模型需要自己如实写“实际模型”，两者不一致时一眼可见（便于模型选型对比）。
// 存储：localStorage `vcsop.deck.modelHint`（不写 config.json：避免三端配置同步问题）。
export const MODEL_HINT_KEY = 'vcsop.deck.modelHint';
export const CUSTOM_HINT = '自定义';
// 版本号更新快，内置列表必然过时 → 选“自定义”可手填（如 “DeepSeek V3.2-Exp”“GPT-5.1”）。
export const MODEL_HINT_PRESETS = ['', 'DeepSeek', 'GPT（OpenAI）', 'Claude（Anthropic）', 'Gemini（Google）', 'Qwen（通义千问）', 'Kimi（Moonshot）', 'GLM（智谱）', 'Doubao（豆包）', CUSTOM_HINT];

function norm(v) { return String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80); }
export function getModelHint() {
  try { return norm(localStorage.getItem(MODEL_HINT_KEY) || ''); } catch (_) { return ''; }
}
export function setModelHint(v) {
  v = norm(v);
  try { if (v) localStorage.setItem(MODEL_HINT_KEY, v); else localStorage.removeItem(MODEL_HINT_KEY); } catch (_) { /* 隐私模式等：只在本次会话生效 */ }
  return v;
}
export function modelHintLabel(v) { return norm(v) || '未指定'; }
function escAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

// 填充下拉 + 自定义输入框（存储值不在预设里 → 视为自定义）
export function fillModelHintSelect(select, input) {
  if (!select) return;
  select.innerHTML = MODEL_HINT_PRESETS.map(p => '<option value="' + escAttr(p) + '">' + escAttr(p || '未指定') + '</option>').join('');
  const cur = getModelHint();
  if (cur && MODEL_HINT_PRESETS.indexOf(cur) < 0) { select.value = CUSTOM_HINT; if (input) { input.hidden = false; input.value = cur; } }
  else { select.value = cur || ''; if (input) { input.hidden = true; input.value = ''; } }
}
// 当前下拉的值（自定义时取输入框）
export function readModelHint(select, input) {
  if (!select) return getModelHint();
  return select.value === CUSTOM_HINT ? norm(input ? input.value : '') : select.value;
}
export function bindModelHint(select, input) {
  if (!select) return;
  fillModelHintSelect(select, input);
  select.addEventListener('change', () => {
    const custom = select.value === CUSTOM_HINT;
    if (input) input.hidden = !custom;
    if (custom && input) input.focus();
    setModelHint(readModelHint(select, input));
  });
  if (input) {
    input.addEventListener('change', () => setModelHint(readModelHint(select, input)));
    input.addEventListener('blur', () => setModelHint(readModelHint(select, input)));
  }
}
