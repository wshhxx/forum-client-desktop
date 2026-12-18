(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.selectForum('linuxdo');
  await wait(420);
  const rows = [...document.querySelectorAll('.row')].filter((r) => !r.querySelector('.pin'));
  (rows[0] || document.querySelector('.row')).click();
  await wait(700);

  const list = document.getElementById('replyList') || document.querySelector('.reply-list');
  const tops = () => [...list.children].filter((n) => n.classList.contains('reply'));
  const foldOf = (floor) => {
    const card = list.querySelector(`.reply[data-floor="${floor}"]`);
    return card ? card.querySelector(':scope > .reply-body > .reply-fold') : null;
  };
  const kidsOf = (floor) => {
    const card = list.querySelector(`.reply[data-floor="${floor}"]`);
    return card ? card.querySelector(':scope > .reply-body > .reply-kids') : null;
  };

  const before = {
    topCount: tops().length,
    floors: tops().map((n) => n.dataset.floor),
    fold6: foldOf('6') ? foldOf('6').querySelector('span').textContent : null,
    fold6Open: foldOf('6') ? foldOf('6').getAttribute('aria-expanded') : null,
    kids6Hidden: kidsOf('6') ? kidsOf('6').hidden : null,
    kids6Count: kidsOf('6') ? kidsOf('6').querySelectorAll(':scope > .reply').length : null,
    kids6Floors: kidsOf('6')
      ? [...kidsOf('6').querySelectorAll(':scope > .reply')].map((n) => n.dataset.floor)
      : [],
    // 6 层下面还挂着 9 层自己的回复（第二级）
    kids9: kidsOf('9') ? kidsOf('9').querySelectorAll(':scope > .reply').length : 0,
    totalReplies: (document.querySelector('.replies-title') || {}).textContent
  };

  foldOf('6').click();
  await wait(200);
  const opened = {
    open: foldOf('6').getAttribute('aria-expanded'),
    label: foldOf('6').querySelector('span').textContent,
    hidden: kidsOf('6').hidden,
    visibleKids: [...kidsOf('6').children].filter((n) => n.offsetParent !== null).length,
    nestedClass: (list.querySelector('.reply[data-floor="7"]') || {}).className
  };

  foldOf('6').click();
  await wait(200);
  const closed = {
    open: foldOf('6').getAttribute('aria-expanded'),
    label: foldOf('6').querySelector('span').textContent,
    hidden: kidsOf('6').hidden
  };

  // 从别的楼层点「回复 #9」：9 在 6 的折叠层里，跳过去之前得先展开
  const jumpBtn = [...list.querySelectorAll('.reply-to')].find((b) => b.dataset.floor === '9');
  let jumped = null;
  if (jumpBtn) {
    jumpBtn.click();
    await wait(700);
    jumped = {
      kids6Hidden: kidsOf('6').hidden,
      fold6Open: foldOf('6').getAttribute('aria-expanded'),
      flashed9: Boolean(list.querySelector('.reply[data-floor="9"].flash')),
      scrollTop: Math.round(document.getElementById('view').scrollTop)
    };
  }

  return { before, opened, closed, jumped };
})();
