(function () {
  var imgs = [].slice.call(document.querySelectorAll('.card-logo img'));
  return imgs.map(function (img) {
    var r = img.getBoundingClientRect();
    var box = img.parentNode.getBoundingClientRect();
    return {
      src: img.getAttribute('src').split('/').pop(),
      w: Math.round(r.width),
      h: Math.round(r.height),
      boxW: Math.round(box.width)
    };
  });
})();
