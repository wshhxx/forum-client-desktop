(async () => {
  document.getElementById('themeBtn').click();
  await new Promise((r) => setTimeout(r, 300));
  const foot = document.querySelector('.panel-foot');
  const chip = document.getElementById('updateChip');
  return {
    foot: Boolean(foot),
    version: document.getElementById('appVersion') ? document.getElementById('appVersion').textContent : '',
    checkBtn: document.getElementById('checkUpdateBtn') ? document.getElementById('checkUpdateBtn').textContent : '',
    chipHidden: chip ? chip.classList.contains('hidden') : null,
    chipText: document.getElementById('updateText') ? document.getElementById('updateText').textContent : '',
    chipTitle: chip ? chip.title : ''
  };
})();
