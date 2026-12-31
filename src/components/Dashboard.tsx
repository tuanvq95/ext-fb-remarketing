import { customerStats } from '../services/stats';
import type { Customer, Ledger } from '../types';

export function Dashboard({ customers, ledger }: { customers: Customer[]; ledger: Ledger }) {
  const s = customerStats(customers, ledger);
  const cells = [
    ['Tổng khách', s.total],
    ['Có số điện thoại', s.phone],
    ['Có địa chỉ', s.address],
    ['Thiếu thông tin', s.missing],
    ['Đã liên hệ', s.contacted],
    ['Chưa liên hệ', s.notContacted],
    ['Không liên hệ', s.blocked],
  ] as const;

  return (
    <section className="card">
      <h2>Thống kê</h2>
      <div className="stats">
        {cells.map(([label, value]) => (
          <div key={label}>
            <strong>{value}</strong>
            <span className="hint">{label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
