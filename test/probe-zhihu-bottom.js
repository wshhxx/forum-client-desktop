'use strict';
// 探针：滚到底（反复设置，防止重绘复位）
(() => {
  const view = document.getElementById('view');
  const hint = document.querySelector('.reply-login-hint');
  const apply = () => { if (view) view.scrollTop = view.scrollHeight; };
  apply();
  let n = 0;
  const timer = setInterval(() => { apply(); if (++n > 40) clearInterval(timer); }, 40);
  return {
    hasHint: Boolean(hint),
    hintText: hint ? hint.innerText : '',
    hintStyle: hint ? { border: getComputedStyle(hint).borderTopStyle, radius: getComputedStyle(hint).borderRadius, width: Math.round(hint.getBoundingClientRect().width) } : null
  };
})();
