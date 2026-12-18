(async () => {
  await new Promise((r) => setTimeout(r, 1300));
  const fold = document.querySelector('.pin-fold');
  if (fold && fold.getAttribute('aria-expanded') === 'false') fold.click();
  await new Promise((r) => setTimeout(r, 300));
  return JSON.stringify({ 文案: fold.querySelector('span').textContent, 可见置顶: [...fold.nextElementSibling.querySelectorAll('.row')].filter((n) => n.offsetParent).length });
})();
