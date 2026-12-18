(async () => {
  await new Promise((r) => setTimeout(r, 1400));
  const fold = document.querySelector('.pin-fold');
  const box = fold && fold.nextElementSibling;
  const out = {
    折叠条: Boolean(fold),
    文案: fold && fold.querySelector('span').textContent,
    展开: fold && fold.getAttribute('aria-expanded'),
    置顶行隐藏: box && box.hidden,
    置顶行数: box ? box.querySelectorAll('.row').length : 0,
    普通行数: document.querySelectorAll('#list > .row').length
  };
  fold.click();
  await new Promise((r) => setTimeout(r, 200));
  out.展开后文案 = fold.querySelector('span').textContent;
  out.展开后隐藏 = box.hidden;
  out.展开后可见置顶 = [...box.querySelectorAll('.row')].filter((n) => n.offsetParent).length;
  out.持久化 = localStorage.getItem('forum-client:pins-open');
  fold.click();
  await new Promise((r) => setTimeout(r, 150));
  out.再收起 = box.hidden && fold.querySelector('span').textContent;
  return JSON.stringify(out);
})();
