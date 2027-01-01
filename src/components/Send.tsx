import { useState } from 'react';
import type { Status } from '../App';
import { CAMPAIGNS_KEY, getCampaigns } from '../storage/campaigns';
import type { Settings } from '../types';
import { CampaignForm } from './CampaignForm';
import { CampaignList } from './CampaignList';
import { SessionCard } from './SessionCard';
import { useSession } from './useSession';
import { useStored } from './useStored';

interface Props {
  settings: Settings;
  selected: ReadonlySet<string>;
  onOpenCustomers: () => void;
  onAddTemplate: () => void;
  notify: (status: Status) => void;
}

export function Send({ settings, selected, onOpenCustomers, onAddTemplate, notify }: Props) {
  const campaigns = useStored(getCampaigns, CAMPAIGNS_KEY) ?? [];
  const session = useSession(false, notify);
  const [draftId, setDraftId] = useState('');
  const drafts = campaigns.filter((c) => c.status === 'DRAFT');
  const known = drafts.some((c) => c.id === draftId);
  const { maxPerHour, dailyLimit, batchLimit, sessionBreakMin, delaySec, sendFrom, sendTo } =
    settings.send;

  return (
    <>
      {/* key: đổi bản nháp thì nạp lại các ô từ bản đó. */}
      <CampaignForm
        key={known ? draftId : 'new'}
        settings={settings}
        drafts={drafts}
        selected={selected}
        session={session}
        draftId={draftId}
        onPick={setDraftId}
        onOpenCustomers={onOpenCustomers}
        onAddTemplate={onAddTemplate}
        notify={notify}
      />
      {session.state && session.status !== 'IDLE' && (
        <SessionCard state={session.state} settings={settings} />
      )}
      <section className="card">
        <h2>Giới hạn hiện tại</h2>
        <p className="hint">
          Tối đa {maxPerHour} khách/giờ, {dailyLimit} khách/ngày, nghỉ ít nhất {delaySec} giây giữa
          hai khách. Mỗi phiên {batchLimit} khách rồi nghỉ {sessionBreakMin} phút. Khung giờ:{' '}
          {sendFrom === sendTo ? 'cả ngày' : `${sendFrom}–${sendTo}`}.
        </p>
      </section>
      <CampaignList
        campaigns={campaigns.filter((c) => c.status !== 'DRAFT')}
        state={session.state}
        onPick={setDraftId}
        notify={notify}
      />
    </>
  );
}
