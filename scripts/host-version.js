'use strict';

function createVscodeBuildId(at) {
  const date = at == null ? new Date() : new Date(at);
  if (!Number.isFinite(date.getTime())) throw new Error('构建时间无效，无法生成安装标识');
  return 'B' + date.toISOString().replace(/[-:.]/g, '');
}

// package.json.version 是唯一版本来源。VS Code 只修改打包暂存清单，不改用户维护的源文件。
function syncVscodePackage(pkg, buildId) {
  const out = JSON.parse(JSON.stringify(pkg));
  const version = String(out.version || '').trim();
  if (!version) throw new Error('package.json.version 为空，无法同步安装版本');
  const id = buildId == null ? createVscodeBuildId() : String(buildId);
  if (!/^B\d{8}T\d{9}Z$/.test(id)) throw new Error('VS Code 构建标识格式无效');
  const config = out.contributes && out.contributes.configuration;
  if (!config || !config.properties) throw new Error('package.json 缺少原生设置配置');
  config.title = 'VibeCodingSOP ' + version + ' [' + id + ']';
  const info = config.properties['md2mind.installedVersion'];
  if (!info) throw new Error('package.json 缺少 md2mind.installedVersion');
  info.default = version;
  info.enum = [version]; // 只读单值，避免版本值与实际安装不一致
  info.description = '安装版本：' + version + '；构建标识：' + id + '（设置页标题也已显示）。升级后请重载窗口。';
  info.markdownDescription = '安装版本：**' + version + '**\n\n构建标识：**' + id + '**\n\n[选择 vault 文件夹…](command:md2mind.selectPlabVaultDir)';
  const vault = config.properties['md2mind.plabVaultDir'];
  if (vault) {
    delete vault.deprecationMessage;
    vault.description = 'vault：选择的文件夹原样使用，不追加任何目录。建议使用侧边栏“选择 vault 文件夹…”；最后选择优先，修改后需重启服务。';
  }
  return out;
}

function manifestMatchesVersion(manifest, version) {
  return !!manifest && manifest.version === String(version || '');
}

module.exports = { createVscodeBuildId, syncVscodePackage, manifestMatchesVersion };
