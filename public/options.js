/* global chrome, document */
const ORIGINS = ['https://*/*', 'http://*/*'];
const $ = (id) => document.getElementById(id);

async function refresh() {
  const granted = await chrome.permissions.contains({ origins: ORIGINS });
  $('status').textContent = granted ? 'Đã cấp quyền' : 'Chưa cấp quyền';
  $('grant').disabled = granted;
  $('revoke').disabled = !granted;
}
$('grant').addEventListener('click', async () => {
  await chrome.permissions.request({ origins: ORIGINS });
  await refresh();
});
$('revoke').addEventListener('click', async () => {
  await chrome.permissions.remove({ origins: ORIGINS });
  await refresh();
});
void refresh();
