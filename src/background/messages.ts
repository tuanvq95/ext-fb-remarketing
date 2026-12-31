import type { BackupKind, Strategy } from '../services/backup';
import { resetSettings, saveSettings } from '../storage/settings';
import type { ConnectionStatus, Page, Settings, SettingsPatch, Template } from '../types';
import { importBackup } from './importBackup';
import * as inbox from './inbox';
import * as connection from './connection';
import * as records from './records';
import * as scanner from './scanner';
import * as sender from './sender';

type Run = { runId: string; runner: string };

export interface Requests {
  'inbox.start': {
    payload: { templateId: string; pageId: string; scanOnly: boolean; keys?: string[] | null };
    result: Run;
  };
  'inbox.resume': { payload: undefined; result: Run };
  'inbox.loaded': { payload: undefined; result: null };
  'inbox.claim': { payload: Run & { threadId: string; name: string }; result: inbox.Claim };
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
  'scan.start': { payload: undefined; result: null };
  'scan.pause': { payload: undefined; result: null };
  'scan.resume': { payload: undefined; result: null };
  'scan.cancel': { payload: undefined; result: null };
  'send.start': { payload: { templateId: string; keys: string[] | null }; result: null };
  'send.pause': { payload: undefined; result: null };
  'send.resume': { payload: undefined; result: null };
  'send.skip': { payload: undefined; result: null };
  'send.end': { payload: undefined; result: null };
  'send.reset': { payload: undefined; result: null };
  'customer.update': { payload: { key: string; patch: records.CustomerPatch }; result: null };
  'customer.delete': { payload: string; result: null };
  'history.clear': { payload: undefined; result: null };
  'template.save': { payload: Omit<Template, 'id'> & { id?: string }; result: Settings };
  'template.delete': { payload: string; result: Settings };
  'backup.import': {
    payload: { kind: BackupKind; text: string; strategy: Strategy };
    result: number;
  };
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
  'inbox.start': (options, tabId) => inbox.start(options, tabId),
  'inbox.resume': (_, tabId) => inbox.resume(tabId),
  'inbox.loaded': (_, tabId) => inbox.tabGone(tabId),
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
  'scan.start': () => scanner.start(),
  'scan.pause': () => scanner.pause(),
  'scan.resume': () => scanner.resume(),
  'scan.cancel': () => scanner.cancel(),
  'send.start': (options) => sender.start(options),
  'send.pause': () => sender.pause(),
  'send.resume': () => sender.resume(),
  'send.skip': () => sender.skip(),
  'send.end': () => sender.end(),
  'send.reset': () => sender.reset(),
  'customer.update': (change) => records.updateCustomer(change),
  'customer.delete': (key) => records.deleteCustomer(key),
  'history.clear': () => records.clearHistory(),
  'template.save': async (template) => records.saveTemplate(template),
  'template.delete': (id) => records.deleteTemplate(id),
  'backup.import': ({ kind, text, strategy }) => importBackup(kind, text, strategy),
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
