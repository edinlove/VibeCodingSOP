// Debug 日志仅在 VS Code Extension Development Host 且用户显式开启时允许。
// production/test/未知模式一律 fail closed。
'use strict';

function shouldEnableDebugLogging(extensionMode, developmentMode, requested) {
  return developmentMode !== undefined &&
    extensionMode === developmentMode &&
    requested === true;
}

module.exports = { shouldEnableDebugLogging };
