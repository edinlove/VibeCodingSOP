// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { showToastMsg } from '../../core/ui/toast.js';

'use strict';

function checkStorageCapacity() {
    try {
      var used = 0;
      for (var key in localStorage) {
        if (localStorage.hasOwnProperty(key)) {
          used += localStorage[key].length * 2; // UTF-16编码，每个字符2字节
        }
      }
      var total = 5 * 1024 * 1024; // 通常为5MB
      var remaining = (total - used) / total * 100;
      return { used: used, total: total, remaining: remaining, ok: remaining > 10 };
    } catch(e) {
      return { used: 0, total: 0, remaining: 0, ok: false, error: e.message };
    }
  }

function safeLocalStorageSet(key, value) {
    try {
      var capacity = checkStorageCapacity();
      if (!capacity.ok) {
        return { success: false, error: '存储空间不足，剩余' + capacity.remaining.toFixed(1) + '%' };
      }
      var strValue = typeof value === 'string' ? value : JSON.stringify(value);
      localStorage.setItem(key, strValue);
      return { success: true };
    } catch(e) {
      if (e.name === 'QuotaExceededError' || e.code === 22) {
        return { success: false, error: '存储空间已满，请清理暂存数据' };
      }
      return { success: false, error: '存储失败：' + e.message };
    }
  }

function saveWithRetry(url, data, maxRetries, callback) {
    var retries = 0;
    function attempt() {
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      })
      .then(function(r) { 
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json(); 
      })
      .then(function(result) {
        globalThis.__vcsopServerDown = false;
        if (result.success) {
          callback(true, null, result); // 传递完整的响应数据
        } else {
          callback(false, result.error || '服务器错误', result);
        }
      })
      .catch(function(err) {
        // fetch 网络层失败（TypeError）= 服务未启动或已停止，重试无意义
        if (err && err.name === 'TypeError') {
          globalThis.__vcsopServerDown = true;
          callback(false, '服务未运行或已停止，请重新启动 node server.js');
          return;
        }
        retries++;
        if (retries < maxRetries) {
          showToastMsg('保存失败，正在重试(' + retries + '/' + maxRetries + ')...');
          setTimeout(attempt, 1000 * retries); // 指数退避
        } else {
          callback(false, '网络错误，已重试' + maxRetries + '次');
        }
      });
    }
    attempt();
  }

function tempNodePrefix(fname) { return 'vcsop.temp.node.' + fname + '.'; }

function tempNodeKey(fname, nodeId) { return tempNodePrefix(fname) + nodeId; }

function tempMdKey(fname) { return 'vcsop.temp.md.' + (fname || 'untitled'); }

(function cleanupLegacyTempSaves() {
    try {
      var legacy = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('tempSave_') === 0) legacy.push(k);
      }
      legacy.forEach(function(k) { localStorage.removeItem(k); });
      if (legacy.length) console.log('[VibeCodingSOP] 已清理 ' + legacy.length + ' 个旧版暂存键');
    } catch (e) {}
  })();

function countTempSaves(fileName) {
    if (!fileName) return 0;
    var count = 0;
    for (var key in localStorage) {
      if (key.indexOf(tempNodePrefix(fileName)) === 0) {
        count++;
      }
    }
    return count;
  }

function safeLocalStorageGet(key) {
    try {
      var value = localStorage.getItem(key);
      if (value === null) return { success: false, error: '数据不存在' };
      try {
        return { success: true, data: JSON.parse(value) };
      } catch(e) {
        return { success: true, data: value }; // 非JSON数据直接返回
      }
    } catch(e) {
      return { success: false, error: '读取失败：' + e.message };
    }
  }

function getTempSaveStats() {
    var stats = { count: 0, keys: [], totalSize: 0 };
    var prefix = 'vcsop.temp.';
    try {
      for (var key in localStorage) {
        if (key.startsWith(prefix)) {
          stats.count++;
          stats.keys.push(key);
          stats.totalSize += localStorage[key].length * 2;
        }
      }
    } catch(e) {}
    return stats;
  }

export { checkStorageCapacity, countTempSaves, getTempSaveStats, safeLocalStorageGet, safeLocalStorageSet, saveWithRetry, tempMdKey, tempNodeKey, tempNodePrefix };
