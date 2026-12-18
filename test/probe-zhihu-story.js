'use strict';
// 探针：日报正文的首图是否真的加载出来、图片尺寸与容器宽度
(() => {
  const art = document.querySelector('#detail .article');
  const imgs = art ? [].slice.call(art.querySelectorAll('img')) : [];
  const info = imgs.slice(0, 4).map((img) => {
    const box = img.getBoundingClientRect();
    return {
      src: img.getAttribute('src').slice(0, 60),
      complete: img.complete,
      natural: img.naturalWidth + 'x' + img.naturalHeight,
      box: Math.round(box.width) + 'x' + Math.round(box.height)
    };
  });
  const style = imgs[0] ? getComputedStyle(imgs[0]) : null;
  return {
    count: imgs.length,
    imgs: info,
    css: style ? { maxWidth: style.maxWidth, width: style.width, height: style.height, display: style.display, objectFit: style.objectFit } : null,
    activeTab: (document.querySelector('.tab.active') || {}).textContent || ''
  };
})();
