(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  document.querySelector('.forum-card[data-forum-id="linuxdo"]').click();
  await sleep(1200);
  const node = document.getElementById('tabs').querySelector('.tab.active');
  return { url: current.url, active: node ? node.textContent.trim() : '' };
})()
