(function () {
  return new Promise(function (resolve) {
    setTimeout(function () {
      var btn = document.querySelector('.detail-more');
      var before = document.querySelectorAll('.reply').length;
      var label = btn ? btn.textContent.trim() : '(no button)';
      if (btn) btn.click();
      setTimeout(function () {
        var btn2 = document.querySelector('.detail-more');
        var after = document.querySelectorAll('.reply[data-floor]').length;
        var nestedPoll = document.querySelector('.replies-sub');
        resolve({
          before: before,
          label: label,
          after: after,
          hidden: btn2 ? btn2.hidden : null,
          buttonText: btn2 ? btn2.textContent.trim() : '',
          floors: Array.from(document.querySelectorAll('.reply[data-key]')).map(function (n) { return n.dataset.key + ':' + (n.dataset.floor || ''); }).join(','),
          title: (document.querySelector('.replies-title') || {}).textContent || '',
          nestedSub: nestedPoll ? nestedPoll.textContent : ''
        });
      }, 800);
    }, 1500);
  });
})()
