import type { Choices } from '../services/backup';
import { resetSettings, saveSettings } from '../storage/settings';
import type {
  CampaignInput,
  ConnectionStatus,
  Page,
  Settings,
  SettingsPatch,
  TemplateInput,
  UrlStatus,
} from '../types';
import * as campaigns from './campaigns';
import { fetchImage, type FetchedImage } from './fetchImage';
import { importBackup, receive, type FilePart } from './importBackup';
import * as inbox from './inbox';
import * as inboxLink from './inboxLink';
import * as connection from './connection';
import * as queue from './queue';
import * as records from './records';
import * as scanner from './scanner';
import * as session from './session';

type Run = inbox.Run;

export interface Requests {
  /** Quét danh sách Inbox, không gửi. */
  'inbox.scan': { payload: { pageId: string; fullScan: boolean }; result: Run };
  'campaign.save': { payload: CampaignInput; result: string };
  'campaign.delete': { payload: string; result: null };
  'campaign.plan': { payload: CampaignInput; result: campaigns.PlanSummary };
  'campaign.start': { payload: string; result: Run };
  'inbox.resume': { payload: undefined; result: Run };
  /**
   * Trang vừa tải (payload là địa chỉ). Trả về phiên cần chạy tiếp, hoặc hội thoại cần kiểm tra
   * nếu tab này do nút Mở Inbox mở.
   */
  'inbox.loaded': { payload: string; result: Run | inboxLink.InboxCheck | null };
  'inbox.next': { payload: Run & { href: string }; result: queue.Next };
  'inbox.commit': { payload: Run; result: queue.Commit };
  'inbox.unopened': { payload: Run & { status: UrlStatus }; result: null };
  'inbox.open': { payload: string; result: null };
  'inbox.checked': { payload: UrlStatus; result: null };
  'inbox.claim': { payload: inbox.ClaimInput; result: inbox.Claim };
  'inbox.report': { payload: inbox.Report; result: null };
  'inbox.halt': { payload: { runId: string; reason: string }; result: null };
  'inbox.finish': { payload: Run; result: null };
  'settings.save': { payload: SettingsPatch; result: Settings };
  'settings.reset': { payload: undefined; result: Settings };
  'auth.login': { payload: undefined; result: ConnectionStatus };
  'auth.logout': { payload: undefined; result: ConnectionStatus };
  'auth.status': { payload: undefined; result: ConnectionStatus };
  'auth.check': { payload: undefined; result: ConnectionStatus };
  'pages.list': { payload: undefined; result: Page[] };
  'pages.select': { payload: string; result: ConnectionStatus };
  'scan.start': { payload: { full: boolean }; result: null };
  'scan.pause': { payload: undefined; result: null };
  'scan.resume': { payload: undefined; result: null };
  'scan.cancel': { payload: undefined; result: null };
  'send.pause': { payload: undefined; result: null };
  'send.skip': { payload: undefined; result: null };
  'send.end': { payload: undefined; result: null };
  'send.reset': { payload: undefined; result: null };
  'customer.update': { payload: { key: string; patch: records.CustomerPatch }; result: null };
  'customer.tag': { payload: records.TagChange; result: null };
  'customer.delete': { payload: string; result: null };
  'history.clear': { payload: undefined; result: null };
  'template.save': {
    payload: { template: TemplateInput; images?: Record<string, string> };
    result: Settings;
  };
  'template.delete': { payload: string; result: Settings };
  'image.fetch': { payload: string; result: FetchedImage };
  'options.open': { payload: undefined; result: null };
  /** Gửi file sao lưu từng đoạn, xong thì gọi backup.import. */
  'backup.part': { payload: FilePart; result: null };
  'backup.import': { payload: { id: string; parts: number; choices: Choices }; result: null };
}

export type RequestType = keyof Requests;
export type Response<T> = { ok: true; data: T } | { ok: false; error: string };

type Handlers = {
  [K in RequestType]: (
    payload: Requests[K]['payload'],
    tabId: number,
  ) => Promise<Requests[K]['result']>;
};

export const handlers: Handlers = {
  'inbox.scan': (options, tabId) => inbox.startScan(options, tabId),
  'campaign.save': (input) => campaigns.save(input),
  'campaign.delete': (id) => campaigns.remove(id),
  'campaign.plan': (input) => campaigns.plan(input),
  'campaign.start': (id, tabId) => campaigns.start(id, tabId),
  'inbox.resume': async (_, tabId) => {
    const run = await inbox.resume(tabId);
    queue.startWatchdog();
    return run;
  },
  'inbox.loaded': async (href, tabId) =>
    (await queue.pageLoaded(tabId, href)) ?? inboxLink.pendingCheck(tabId),
  'inbox.next': (input) => queue.next(input),
  'inbox.commit': (run) => queue.commit(run),
  'inbox.unopened': (input) => queue.unopened(input),
  'inbox.open': (key) => inboxLink.openInbox(key),
  'inbox.checked': (status, tabId) => inboxLink.reportCheck(tabId, status),
  'inbox.claim': (input) => inbox.claim(input),
  'inbox.report': (input) => inbox.report(input),
  'inbox.halt': (input) => inbox.halt(input),
  'inbox.finish': (run) => inbox.finish(run),
  'settings.save': async (patch) => {
    const before = (await connection.status()).state;
    // Đổi App ID thì token cũ không còn đúng ứng dụng.
    if (patch.facebook?.appId !== undefined && before !== 'DISCONNECTED') await connection.logout();
    return saveSettings(patch);
  },
  'settings.reset': () => resetSettings(),
  'auth.login': () => connection.login(),
  'auth.logout': async () => {
    await connection.logout();
    return connection.status();
  },
  'auth.status': () => connection.status(),
  'auth.check': () => connection.checkConnection(),
  'pages.list': () => connection.listPages(),
  'pages.select': (pageId) => connection.selectPage(pageId),
  'scan.start': ({ full }) => scanner.start(full),
  'scan.pause': () => scanner.pause(),
  'scan.resume': () => scanner.resume(),
  'scan.cancel': () => scanner.cancel(),
  'send.pause': () => session.pause(),
  'send.skip': () => session.skip(),
  'send.end': () => session.end(),
  'send.reset': () => session.reset(),
  'customer.update': (change) => records.updateCustomer(change),
  'customer.tag': async (change) => records.tagCustomers(change),
  'customer.delete': (key) => records.deleteCustomer(key),
  'history.clear': () => records.clearHistory(),
  'template.save': async (input) => records.saveTemplate(input),
  'template.delete': (id) => records.deleteTemplate(id),
  'image.fetch': (url) => fetchImage(url),
  'options.open': async () => {
    await chrome.runtime.openOptionsPage();
    return null;
  },
  'backup.part': (part) => receive(part),
  'backup.import': (input) => importBackup(input),
};

export async function handle(
  type: string,
  payload: unknown,
  tabId = -1,
): Promise<Response<unknown>> {
  try {
    if (!Object.hasOwn(handlers, type)) throw new Error(`Yêu cầu không hỗ trợ: ${type}`);
    const handler = handlers[type as RequestType] as (
      value: unknown,
      tab: number,
    ) => Promise<unknown>;
    return { ok: true, data: await handler(payload, tabId) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
