import * as inbox from './inbox';
import { handle } from './messages';
import * as queue from './queue';
import * as scanner from './scanner';

// Worker có thể bị Chrome dừng giữa chừng: alarm đánh thức và chạy tiếp từ checkpoint.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === scanner.ALARM) void scanner.kick();
  if (alarm.name === queue.ALARM) void queue.watch();
});
void scanner.kick();
// Phải xong trước khi bước khác ghi lại trạng thái, vì sau đó không còn nhận ra phiên cũ.
const cleaned = inbox.closeOldSession().catch(() => undefined);
chrome.runtime.onStartup.addListener(() => {
  void cleaned.then(inbox.pauseAfterRestart);
  void scanner.autoSync();
});
// Cập nhật extension thì trang đang mở mất liên lạc với bản mới.
chrome.runtime.onInstalled.addListener(() => void cleaned.then(inbox.pauseAfterRestart));
// Alarm của phần gửi bằng Send API trong bản cũ.
void chrome.alarms.clear('send');

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  void handle(message?.type, message?.payload, sender.tab?.id).then(sendResponse);
  return true; // trả lời bất đồng bộ
});

chrome.tabs.onRemoved.addListener((tabId) => void inbox.tabGone(tabId));

chrome.action.onClicked.addListener((tab) => {
  if (tab.id === undefined) return;
  // Tab không phải Facebook thì không có content script: bỏ qua.
  chrome.tabs.sendMessage(tab.id, { type: 'sidebar.toggle' }).catch(() => undefined);
});
