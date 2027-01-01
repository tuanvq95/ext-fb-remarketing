import type { Status } from '../App';
import { runInbox } from '../content/inbox/runner';
import { getSendState, SEND_KEY } from '../storage/sendState';
import { request } from './request';
import { useStored } from './useStored';

export type Launch = Promise<{ runId: string; runner: string }>;

/**
 * Phiên đang chạy trên Inbox. Chỉ có một phiên tại một thời điểm, nên các nút của tab Gửi và
 * tab Khách chỉ điều khiển phiên đúng loại của mình.
 */
export function useSession(scanOnly: boolean, notify: (status: Status) => void) {
  const state = useStored(getSendState, SEND_KEY);
  const fail = (error: Error) => notify({ text: error.message, error: true });
  const call = (work: Promise<unknown>) => void work.catch(fail);
  const launch = (work: Launch) => void work.then((run) => runInbox(run, request)).catch(fail);

  const active = state?.status === 'RUNNING' || state?.status === 'PAUSED';
  const mine = state?.scanOnly === scanOnly;
  const status = state && mine ? state.status : 'IDLE';
  return {
    state,
    /** Trạng thái của phiên đúng loại; phiên loại kia tính là IDLE. */
    status,
    /** Đang có phiên, kể cả loại kia. */
    active,
    mine: active && mine,
    launch,
    pause: () => call(request('send.pause')),
    resume: () => launch(request('inbox.resume')),
    skip: () => call(request('send.skip')),
    end: () => {
      if (confirm('Kết thúc phiên? Không chạy tiếp được.')) call(request('send.end'));
    },
    reset: () => {
      if (confirm('Xoá tiến độ phiên? Khách đã nhận vẫn không bị gửi lại.')) {
        call(request('send.reset'));
      }
    },
  };
}
