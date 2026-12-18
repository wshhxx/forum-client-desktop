(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  const folds = Array.from(document.querySelectorAll('.reply-fold'));
  const first = folds[0];
  const kids = first.nextElementSibling;
  const head = document.querySelector('.replies-title');
  const all = document.querySelector('.replies-fold-all');
  const visible = () =>
    [...document.querySelectorAll('.reply-list .reply')].filter((n) => n.offsetParent !== null).length;
  const out = {
    折叠按钮: folds.length,
    标题: head ? head.textContent.replace(/\s+/g, ' ').trim() : null,
    总开关: all ? all.textContent.trim() : null,
    默认展开: first.getAttribute('aria-expanded'),
    子区隐藏: kids.hidden,
    可见楼层: visible()
  };
  first.click();
  await new Promise((r) => setTimeout(r, 200));
  out.点开后隐藏 = kids.hidden;
  out.展开文案 = first.querySelector('span').textContent;
  first.click();
  await new Promise((r) => setTimeout(r, 200));
  out.再收起 = kids.hidden && first.getAttribute('aria-expanded') === 'false';

  // 总开关：一次全开、再一次全收
  if (all) {
    all.click();
    await new Promise((r) => setTimeout(r, 300));
    out.全开 = {
      按钮: all.textContent.trim(),
      展开数: document.querySelectorAll('.reply-fold.is-open').length,
      可见楼层: visible()
    };
    all.click();
    await new Promise((r) => setTimeout(r, 300));
    out.全收 = {
      按钮: all.textContent.trim(),
      展开数: document.querySelectorAll('.reply-fold.is-open').length,
      可见楼层: visible()
    };
  }

  // 跳楼：24 楼的「回复 #3」，3 楼在别层的折叠区里，得先展开
  const card = document.querySelector('.reply[data-key="85223"]');
  const jump = card && card.querySelector('.reply-to');
  out.有跳楼链接 = jump ? jump.textContent.trim() : null;
  if (jump) {
    jump.click();
    await new Promise((r) => setTimeout(r, 700));
    const target = document.querySelector('.reply[data-floor="3"]');
    out.跳楼落点 = Math.round(target.getBoundingClientRect().top);
    out.高亮 = target.className;
    out.跳楼后展开数 = document.querySelectorAll('.reply-fold.is-open').length;
  }
  return JSON.stringify(out);
})();
