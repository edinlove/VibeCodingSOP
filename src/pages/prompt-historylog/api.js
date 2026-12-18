// Prompt History Log API：原页面直接 fetch；共享 getJson 带重试，行为不同。
export function listHistoryLog(page, pageSize, searchType, searchValue) {
  var url = '/api/prompt/historylog?page=' + page + '&limit=' + pageSize;
  if (searchValue) {
    url += '&searchType=' + encodeURIComponent(searchType) + '&search=' + encodeURIComponent(searchValue);
  }
  return fetch(url).then(function(res) { return res.json(); });
}

export function fetchHistoryLogFile(fileName) {
  return fetch('/api/prompt/historylog/' + encodeURIComponent(fileName))
    .then(function(res) { return res.json(); });
}
