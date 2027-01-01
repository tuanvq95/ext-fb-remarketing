import { estimateSeconds, planCampaign } from '../services/campaignService';
import { customerKey } from '../services/customerService';
import { nextAllowed } from '../services/schedule';
import { compose, templateHash, unresolved, validateTemplate } from '../services/templateService';
import { changeCampaigns, getCampaigns } from '../storage/campaigns';
import { getCustomers } from '../storage/customers';
import { getImages, withImages } from '../storage/images';
import * as store from '../storage/sendState';
import { getSettings } from '../storage/settings';
import type { Campaign, CampaignInput, TemplateSnapshot } from '../types';
import { begin, type Run } from './inbox';
import { startWatchdog } from './queue';
import { assertNoCooldown, reset } from './session';

export interface PlanSummary {
  total: number;
  /** Quá 24 giờ kể từ tin cuối của khách, hoặc không rõ. */
  late: number;
  fallback: number;
  excluded: { reason: string; count: number }[];
  /** Giây gửi, chưa tính lúc ngoài khung giờ. */
  seconds: number;
  /** Số ngày cần do giới hạn mỗi ngày. */
  days: number;
}

/** Lưu bản nháp; chiến dịch đã chạy thì không sửa được. */
export async function save(input: CampaignInput): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error('Nhập tên chiến dịch');
  if (!/^\d+$/.test(input.pageId)) throw new Error('Không xác định được Page của chiến dịch');
  const fields = {
    name,
    pageId: input.pageId,
    templateId: input.templateId,
    customText: input.customText,
    content: input.content ?? null,
    recipientKeys: input.recipientKeys && [...new Set(input.recipientKeys)],
  };
  const id = input.id ?? crypto.randomUUID();
  await changeCampaigns((all) => {
    const old = all.find((c) => c.id === id);
    if (old) {
      if (old.status !== 'DRAFT') throw new Error('Chiến dịch đã chạy, hãy sao chép để sửa');
      return all.map((c) => (c === old ? { ...old, ...fields } : c));
    }
    if (input.id) throw new Error('Chiến dịch không còn nữa');
    const draft: Campaign = {
      ...fields,
      id,
      status: 'DRAFT',
      template: null,
      total: 0,
      counts: store.emptyCounts(),
      failedKeys: [],
      createdAt: Date.now(),
      startedAt: 0,
      endedAt: 0,
    };
    return [draft, ...all];
  });
  return id;
}

export async function remove(id: string): Promise<null> {
  await changeCampaigns((all) => {
    if (all.find((c) => c.id === id)?.status === 'RUNNING') {
      throw new Error('Chiến dịch đang chạy, hãy Kết thúc trước');
    }
    return all.filter((c) => c.id !== id);
  });
  return null;
}

async function prepare(input: Omit<CampaignInput, 'id' | 'name'>) {
  const settings = await getSettings();
  const saved = settings.templates.find((t) => t.id === input.templateId && t.enabled);
  if (!saved) throw new Error('Template không tồn tại hoặc đang tắt');
  const template = { ...saved, content: input.content ?? saved.content };
  const invalid = validateTemplate(template);
  if (invalid) throw new Error(invalid);
  const content = compose(template, input.customText);
  const empty = unresolved(content);
  if (empty.length) throw new Error(`Chưa có giá trị cho: {{${empty.join('}}, {{')}}}`);
  const images = template.images.map((image) => image.id);
  const stored = await getImages(images);
  if (images.some((id) => !stored[id])) {
    throw new Error('Template có ảnh bị thiếu, hãy sửa template và thêm lại ảnh');
  }
  const snapshot: TemplateSnapshot = {
    name: template.name,
    content,
    hash: await templateHash(content, Object.values(stored)),
    images,
  };
  const [customers, ledger] = await Promise.all([getCustomers(), store.getLedger()]);
  const plan = planCampaign(input, snapshot, customers, ledger, Date.now());
  return { settings, snapshot, plan };
}

/** Số liệu cho bảng xác nhận trước khi chạy. */
export async function plan(input: CampaignInput): Promise<PlanSummary> {
  const { settings, plan } = await prepare(input);
  const total = plan.recipients.length;
  const left = Math.max(0, settings.send.dailyLimit - (await store.getGuard()).count);
  return {
    total,
    late: plan.late,
    fallback: plan.fallback,
    excluded: plan.excluded,
    seconds: estimateSeconds(total, settings.send),
    days: 1 + Math.ceil(Math.max(0, total - left) / settings.send.dailyLimit),
  };
}

export async function start(id: string, tabId: number): Promise<Run> {
  const campaign = (await getCampaigns()).find((c) => c.id === id);
  if (!campaign) throw new Error('Chiến dịch không còn nữa');
  if (campaign.status !== 'DRAFT') throw new Error('Chiến dịch này đã chạy rồi');
  await assertNoCooldown();
  const template = (await getSettings()).templates.find((t) => t.id === campaign.templateId);
  const ids = template?.images.map((image) => image.id) ?? [];
  // Giữ khoá ảnh tới khi chiến dịch đã ghi ảnh nó dùng, để không ảnh nào bị dọn giữa chừng.
  return withImages(ids, {}, async () => {
    const { settings, snapshot, plan } = await prepare(campaign);
    const queue = plan.recipients.map(customerKey);
    if (!queue.length) throw new Error('Không có khách nào để gửi');
    const run = { runId: id, runner: crypto.randomUUID() };
    const now = Date.now();
    await begin({
      ...store.idleSend(),
      ...run,
      status: 'RUNNING',
      tabId,
      pageId: campaign.pageId,
      template: snapshot,
      queue,
      targets: [],
      total: queue.length,
      nextAt: nextAllowed(now, settings.send),
      startedAt: now,
    });
    try {
      await changeCampaigns((all) =>
        all.map((c) =>
          c.id === id
            ? { ...c, status: 'RUNNING', template: snapshot, total: queue.length, startedAt: now }
            : c,
        ),
      );
    } catch (error) {
      await reset();
      throw error;
    }
    startWatchdog();
    return run;
  });
}
