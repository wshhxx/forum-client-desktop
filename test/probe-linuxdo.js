(function () {
  var cards = document.querySelectorAll('.forum-card');
  var card = null;
  for (var i = 0; i < cards.length; i += 1) {
    if (cards[i].dataset.forumId === 'linuxdo') card = cards[i];
  }
  if (!card) return { cards: cards.length, found: false };
  card.click();
  return new Promise(function (resolve) {
    setTimeout(function () {
      resolve({
        cards: cards.length,
        found: true,
        hallHidden: document.querySelector('#hall').hidden !== false,
        rows: document.querySelectorAll('.row').length,
        tabs: document.querySelectorAll('.tab').length,
        hall: document.querySelector('#hall').className,
        list: document.querySelector('#list').className
      });
    }, 900);
  });
})();
