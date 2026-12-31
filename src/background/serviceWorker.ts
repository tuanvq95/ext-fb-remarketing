import * as inbox from './inbox';
import { handle } from './messages';
import * as scanner from './scanner';
import * as sender from './sender';

// Worker có thể bị Chrome dừng giữa chừng: alarm đánh thức và chạy tiếp từ checkpoint.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === scanner.ALARM) void scanner.kick();
  if (alarm.name === sender.ALARM) void sender.kick();
});
void scanner.kick();
void sender.kick();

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
