// HTTP 客户端（D1）：原 index.html 内的 fetchWithRetry 抽到此处；后续页面模块统一使用
export function fetchWithRetry(url, options, maxRetries, retryDelay) {
  maxRetries = maxRetries || 3;
  retryDelay = retryDelay || 1000;
  return new Promise(function (resolve, reject) {
    function attempt(n) {
      fetch(url, options)
        .then(function (response) {
          if (!response.ok && n < maxRetries) {
            throw new Error('HTTP ' + response.status);
          }
          globalThis.__vcsopServerDown = false;
          resolve(response);
        })
        .catch(function (error) {
          if (error && error.name === 'TypeError') {
            globalThis.__vcsopServerDown = true;
            reject(new Error('服务未运行或已停止（网络请求失败）'));
            return;
          }
          if (n < maxRetries) {
            console.log('请求失败，第' + (n + 1) + '次重试...', error.message);
            setTimeout(function () { attempt(n + 1); }, retryDelay * n);
          } else {
            reject(new Error('请求失败（已重试' + maxRetries + '次）：' + error.message));
          }
        });
    }
    attempt(0);
  });
}

export function getJson(url, options) {
  return fetchWithRetry(url, options).then(function (r) { return r.json(); });
}

export function postJson(url, body, options) {
  const opts = Object.assign({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, options || {});
  return fetchWithRetry(url, opts).then(function (r) { return r.json(); });
}
