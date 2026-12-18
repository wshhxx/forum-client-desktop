(async () => {
  const btn = document.querySelector('.hall-add');
  if (btn) btn.click();
  await new Promise((r) => setTimeout(r, 400));
  const modal = document.getElementById('addModal');
  const input = document.getElementById('addUrl');
  const result = {
    btn: Boolean(btn),
    modalClass: modal ? modal.className : null,
    display: modal ? getComputedStyle(modal).display : null,
    hasInput: Boolean(input),
    inputRect: input ? JSON.parse(JSON.stringify(input.getBoundingClientRect())) : null
  };
  if (input) {
    input.value = 'https://forum.example.org';
    const form = document.getElementById('addForm');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 500));
    result.resultClass = document.getElementById('addResult').className;
    result.kind = document.getElementById('addKind').textContent;
    result.detail = document.getElementById('addDetail').textContent;
    result.name = document.getElementById('addName').value;
    result.status = document.getElementById('addStatus').textContent;
  }
  return result;
})()
