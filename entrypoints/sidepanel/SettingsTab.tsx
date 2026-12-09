import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { formatClock } from '@/core/clock';
import { useStorageItem } from '@/shared/hooks';
import {
  DEFAULT_SETTINGS,
  clockItem,
  exportBackup,
  huntsItem,
  importBackup,
  settingsItem,
  withDefaults,
  type Settings,
} from '@/shared/storage';

const SOURCE_LABEL = { akamai: 'Giờ chuẩn (time.akamai.com)', 'shopee-date': 'Header Date của Shopee', local: 'Đồng hồ máy' };

export function SettingsTab() {
  const settings = withDefaults(useStorageItem(settingsItem));
  const clock = useStorageItem(clockItem);
  const [backupUrl, setBackupUrl] = useState<string>();
  const [message, setMessage] = useState('');

  useEffect(
    () => () => {
      if (backupUrl) URL.revokeObjectURL(backupUrl);
    },
    [backupUrl],
  );

  const save = (patch: Partial<Settings>) => void settingsItem.setValue({ ...settings, ...patch });
  const t = settings.thresholds;
  const setT = (p: Partial<Settings['thresholds']>) => save({ thresholds: { ...t, ...p } });
  const r = settings.rules;
  const setR = (p: Partial<Settings['rules']>) => save({ rules: { ...r, ...p } });

  const prepareBackup = async () => {
    const blob = new Blob([JSON.stringify(await exportBackup(), null, 2)], { type: 'application/json' });
    setBackupUrl(URL.createObjectURL(blob));
  };

  const restore = async (file: File | undefined) => {
    if (!file) return;
    try {
      await importBackup(JSON.parse(await file.text()));
      setMessage('✅ Đã khôi phục dữ liệu.');
    } catch (e) {
      setMessage(`❌ ${(e as Error).message}`);
    }
  };

  return (
    <>
      <h2>Chế độ săn</h2>
      <div className="card">
        <label className="row">
          <input type="checkbox" checked={settings.sound} onChange={(e) => save({ sound: e.target.checked })} />
          Âm thanh đếm ngược 3-2-1 và báo giờ mở
        </label>
        <label className="row">
          <input type="checkbox" checked={settings.flash} onChange={(e) => save({ flash: e.target.checked })} />
          Nhấp nháy khi mã mở (tự tắt nếu máy bật giảm chuyển động)
        </label>
        <p className="small muted">
          Thông báo trước 5 phút · mở trang mã trước 60 giây · đồng hồ trên trang từ 2 phút trước giờ mở.
        </p>
      </div>

      <h2>Xếp hạng mã</h2>
      <div className="card">
        <div className="grid2">
          <label className="field">
            💎 Xuất sắc từ (nghìn đ)
            <input type="number" min={0} value={t.excellentAmount / 1000} onChange={(e) => setT({ excellentAmount: +e.target.value * 1000 })} />
          </label>
          <label className="field">
            hoặc từ (% đơn)
            <input type="number" min={0} value={t.excellentPct * 100} onChange={(e) => setT({ excellentPct: +e.target.value / 100 })} />
          </label>
          <label className="field">
            🔥 Tốt từ (nghìn đ)
            <input type="number" min={0} value={t.goodAmount / 1000} onChange={(e) => setT({ goodAmount: +e.target.value * 1000 })} />
          </label>
          <label className="field">
            hoặc từ (% đơn)
            <input type="number" min={0} value={t.goodPct * 100} onChange={(e) => setT({ goodPct: +e.target.value / 100 })} />
          </label>
          <label className="field">
            Gợi ý thêm món khi giá thực tế ≤ (% giá món)
            <input
              type="number"
              min={0}
              max={100}
              value={Math.round(settings.addItemMaxRatio * 100)}
              onChange={(e) => save({ addItemMaxRatio: +e.target.value / 100 })}
            />
          </label>
        </div>
      </div>

      <h2>Luật áp mã của Shopee</h2>
      <div className="notice warn">
        ⚠️ Các luật dưới đây <b>chưa được xác minh</b>. Hãy thử trên trang thanh toán thật (xem docs/verification.md) rồi chỉnh cho khớp.
      </div>
      <div className="card">
        <label className="row">
          <input type="checkbox" checked={r.platformMinAfterShopVoucher} onChange={(e) => setR({ platformMinAfterShopVoucher: e.target.checked })} />
          L4 – Đơn tối thiểu của mã Shopee tính <b>sau</b> khi trừ mã shop
        </label>
        <label className="row">
          <input
            type="checkbox"
            checked={r.platformPercentAfterShopVoucher}
            onChange={(e) => setR({ platformPercentAfterShopVoucher: e.target.checked })}
          />
          L5 – Mã Shopee giảm % tính trên tiền <b>sau</b> khi trừ mã shop
        </label>
        <label className="row">
          <input type="checkbox" checked={r.freeshipMinAfterShopVoucher} onChange={(e) => setR({ freeshipMinAfterShopVoucher: e.target.checked })} />
          L10 – Đơn tối thiểu của mã freeship tính <b>sau</b> khi trừ mã shop
        </label>
        <label className="row">
          <input type="checkbox" checked={r.paymentAfterPlatformVoucher} onChange={(e) => setR({ paymentAfterPlatformVoucher: e.target.checked })} />
          L11 – Ưu đãi thanh toán tính trên tiền hàng <b>sau</b> khi trừ cả mã Shopee (bỏ chọn: chỉ sau mã shop)
        </label>
        <div className="grid2" style={{ marginTop: 6 }}>
          <label className="field">
            L7 – Xu dùng tối đa (% mỗi đơn)
            <input
              type="number"
              min={0}
              max={100}
              value={r.coinMaxPct}
              onChange={(e) => setR({ coinMaxPct: Math.min(100, Math.max(0, +e.target.value)) })}
            />
          </label>
          <label className="field">
            L7 – Xu tối đa mỗi đơn (0 = không giới hạn)
            <input
              type="number"
              min={0}
              value={r.coinMaxPerCheckout}
              onChange={(e) => setR({ coinMaxPerCheckout: Math.max(0, Math.floor(+e.target.value)) })}
            />
          </label>
          <label className="field">
            1 Xu hoàn lại đáng giá (đ, khi so sánh)
            <input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={r.xuFactor}
              onChange={(e) => setR({ xuFactor: Math.min(1, Math.max(0, +e.target.value)) })}
            />
          </label>
        </div>
        <label className="field" style={{ marginTop: 6, maxWidth: 220 }}>
          Số lần thanh toán tối đa được xét
          <input type="number" min={1} max={6} value={r.maxCheckouts} onChange={(e) => setR({ maxCheckouts: Math.max(1, +e.target.value) })} />
        </label>
        <button style={{ marginTop: 6 }} onClick={() => save({ rules: DEFAULT_SETTINGS.rules, thresholds: DEFAULT_SETTINGS.thresholds })}>
          Khôi phục mặc định
        </button>
      </div>

      <h2>Sao lưu</h2>
      <div className="card">
        <div className="row">
          <button onClick={() => void prepareBackup()}>Tạo file sao lưu</button>
          {backupUrl && (
            <a href={backupUrl} download={`shoppiii-backup-${new Date().toISOString().slice(0, 10)}.json`}>
              ⬇ Tải xuống
            </a>
          )}
        </div>
        <label className="field" style={{ marginTop: 8 }}>
          Khôi phục từ file
          <input type="file" accept="application/json" onChange={(e) => void restore(e.target.files?.[0])} />
        </label>
        {message && <p className="small">{message}</p>}
        <button
          style={{ marginTop: 8 }}
          onClick={async () => {
            if (!confirm('Xóa toàn bộ lịch săn và lịch sử?')) return;
            await huntsItem.setValue([]);
          }}
        >
          Xóa lịch săn & lịch sử
        </button>
      </div>

      <h2>Chẩn đoán</h2>
      <div className="card small">
        {clock ? (
          <table>
            <tbody>
              <tr>
                <td>Nguồn giờ</td>
                <td>{SOURCE_LABEL[clock.source]}</td>
              </tr>
              <tr>
                <td>Độ lệch máy</td>
                <td className="mono">{clock.offsetMs} ms</td>
              </tr>
              <tr>
                <td>Sai số</td>
                <td className="mono">±{clock.uncertaintyMs} ms</td>
              </tr>
              <tr>
                <td>Ping</td>
                <td className="mono">{clock.rttMs} ms</td>
              </tr>
              <tr>
                <td>Đối chiếu giờ Shopee</td>
                <td>
                  {clock.shopeeCheck === 'agree' ? '🟢 khớp' : clock.shopeeCheck === 'disagree' ? '🔴 lệch' : '— không kiểm tra được'}
                  {clock.shopeeOffsetMs !== undefined && <span className="muted mono"> ({clock.shopeeOffsetMs} ms, ±0,5 s)</span>}
                </td>
              </tr>
              <tr>
                <td>Đồng bộ lúc</td>
                <td className="mono">{formatClock(clock.syncedAt)}</td>
              </tr>
            </tbody>
          </table>
        ) : (
          'Chưa đồng bộ giờ.'
        )}
        <p className="muted">
          Phiên bản {browser.runtime.getManifest().version} · Quyền: storage, alarms, notifications, sidePanel, shopee.vn, time.akamai.com.
        </p>
        <p className="muted" style={{ marginBottom: 0 }}>
          🔒 Shoppiii không bao giờ tự bấm, tự đặt hàng, tự tải lại trang Shopee, và không đọc cookie hay mật khẩu. Dữ liệu chỉ nằm trên máy này.
        </p>
      </div>
    </>
  );
}
