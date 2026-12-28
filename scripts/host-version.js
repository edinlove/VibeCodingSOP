'use strict';
// package.json.version 是唯一版本来源。VSCode 只修改打包暂存清单，不改用户维护的源文件。
function syncVscodePackage(pkg) {
  const out = JSON.parse(JSON.stringify(pkg));
  const version = String(out.version || '').trim();
  if (!version) throw new Error('package.json.version 为空，无法同步安装版本');
  const config = out.contributes && out.contributes.configuration;
  if (!config || !config.properties) throw new Error('package.json 缺少原生设置配置');
  config.title = 'VibeCodingSOP（安装版本 ' + version + '）';
  const info = config.properties['md2mind.installedVersion'];
  if (!info) throw new Error('package.json 缺少 md2mind.installedVersion');
  info.default = version;
  info.enum = [version]; // 仅一个只读选项，防止把显示版本误改成与实际安装不一致的值
  info.description = '当前安装的 VibeCodingSOP 插件版本（只读显示，由构建从 package.json 同步）。如需升级请安装对应 VSIX 并重载窗口，不要手改版本值。';
  info.markdownDescription = '当前安装的 VibeCodingSOP 插件版本：**' + version + '**（只读显示，由构建从 package.json 同步）。如需升级请安装对应 VSIX 并重载窗口，不要手改版本值。\n\n[选择 plab vault 目录…](command:md2mind.selectPlabVaultDir) · [查看实际目录与配置文件…](command:md2mind.showRuntimeInfo)';
  return out;
}

function manifestMatchesVersion(manifest, version) {
  return !!manifest && manifest.version === String(version || '');
}

module.exports = { syncVscodePackage, manifestMatchesVersion };
