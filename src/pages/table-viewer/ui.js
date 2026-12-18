export function initHeaderTooltips() {
    var tip = document.createElement('div');
    tip.className = 'vcsop-header-tip';
    document.body.appendChild(tip);
    var current = null;
    document.addEventListener('mouseover', function(e) {
      var t = e.target && e.target.closest ? e.target.closest('.tabulator-col-title') : null;
      if (!t || t === current) return;
      current = t;
      if (t.scrollWidth > t.clientWidth + 1) {
        tip.textContent = (t.textContent || '').trim();
        tip.style.display = tip.textContent ? 'block' : 'none';
      } else {
        tip.style.display = 'none';
      }
    });
    document.addEventListener('mousemove', function(e) {
      if (tip.style.display === 'block') {
        tip.style.left = (e.clientX + 12) + 'px';
        tip.style.top = (e.clientY + 16) + 'px';
      }
    });
    document.addEventListener('mouseout', function(e) {
      if (!current) return;
      var to = e.relatedTarget;
      if (to && current.contains && current.contains(to)) return;
      current = null;
      tip.style.display = 'none';
    });
}
