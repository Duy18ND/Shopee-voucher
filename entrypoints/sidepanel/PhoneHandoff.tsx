import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { encodeBundle, splitForQr, toPhoneHunt, type PhoneBundle } from '@/core/bundle';
import { buildIcs, bundleEvents } from '@/core/ics';
import type { SalePlan, SalePlanSpec } from '@/core/plan';
import type { OptimizerInput } from '@/core/types';

/** QR code as one SVG path (bundled encoder, no remote code). */
export function QrSvg({ text, size = 300 }: { text: string; size?: number }) {
  const path = useMemo(() => {
    const qr = qrcode(0, 'L');
    qr.addData(text, 'Byte');
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { d, n: n + 8 };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${path.n} ${path.n}`} width={size} height={size} shapeRendering="crispEdges" role="img" aria-label="Mã QR" data-qr style={{ background: '#fff' }}>
      <path d={path.d} fill="#000" />
    </svg>
  );
}

function useObjectUrl(content: string | undefined, type: string): string | undefined {
  const url = useMemo(() => (content === undefined ? undefined : URL.createObjectURL(new Blob([content], { type }))), [content, type]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

export function PhoneHandoff({ plan, spec, base }: { plan: SalePlan; spec: SalePlanSpec; base: Omit<OptimizerInput, 'items'> }) {
  const [withCart, setWithCart] = useState(true);
  const [parts, setParts] = useState<string[] | undefined>();
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(true);

  const bundle = useMemo<PhoneBundle>(
    () => ({
      v: 1,
      createdAt: Date.now(),
      name: spec.name,
      saleAt: spec.at,
      hunts: plan.hunts.filter((p) => p.status === 'HUNT' || p.status === 'OPTIONAL').map((p) => toPhoneHunt(p.hunt)),
      timeline: plan.timeline.map((e) => ({ at: e.at, kind: e.kind, text: e.text, optional: e.optional })),
      draft: withCart && plan.items.length ? { ...base, items: plan.items } : undefined,
    }),
    [plan, spec.name, spec.at, base, withCart],
  );

  // A new plan invalidates codes already shown.
  useEffect(() => setParts(undefined), [bundle]);

  useEffect(() => {
    if (!parts || parts.length < 2 || !auto) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % parts.length), 2_000);
    return () => clearInterval(id);
  }, [parts, auto]);

  const json = useMemo(() => JSON.stringify(bundle, null, 1), [bundle]);
  const ics = useMemo(() => buildIcs(bundleEvents(bundle, Date.now()), Date.now()), [bundle]);
  const jsonUrl = useObjectUrl(json, 'application/json');
  const icsUrl = useObjectUrl(ics, 'text/calendar');
  const fileBase = `shoppiii-${spec.name.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'ke-hoach'}`;

  return (
    <div className="card no-print">
      <h3 style={{ marginTop: 0 }}>📱 Gửi sang điện thoại</h3>
      <p className="small muted">
        Mở web app Shoppiii trên iPhone → tab <b>📥 Nhận</b> → <b>Quét mã QR</b>, hướng camera vào mã dưới đây. Dữ liệu đi thẳng từ màn hình sang điện thoại, không qua
        máy chủ nào. Gồm {bundle.hunts.length} lượt săn, lịch trình{bundle.draft ? `, ${bundle.draft.items.length} món và các mã để tính lại` : ''}.
      </p>
      <label className="row small">
        <input type="checkbox" style={{ width: 'auto' }} checked={withCart} onChange={(e) => setWithCart(e.target.checked)} />
        Kèm món và mã (để tính lại trên điện thoại khi trượt mã)
      </label>
      {!parts ? (
        <button style={{ marginTop: 6 }} onClick={() => void encodeBundle(bundle).then((enc) => (setIndex(0), setParts(splitForQr(enc))))}>
          Tạo mã QR
        </button>
      ) : (
        <div style={{ textAlign: 'center', marginTop: 6 }}>
          <QrSvg text={parts[index % parts.length]!} />
          {parts.length > 1 && (
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="ghost" onClick={() => (setAuto(false), setIndex((i) => (i - 1 + parts.length) % parts.length))}>
                ◀
              </button>
              <span className="mono" data-qr-index>
                Mã {(index % parts.length) + 1}/{parts.length}
              </span>
              <button className="ghost" onClick={() => (setAuto(false), setIndex((i) => (i + 1) % parts.length))}>
                ▶
              </button>
              <label className="small row">
                <input type="checkbox" style={{ width: 'auto' }} checked={auto} onChange={(e) => setAuto(e.target.checked)} />
                tự chuyển
              </label>
            </div>
          )}
          <p className="small muted">Điện thoại tự ghép các mã; quét theo thứ tự nào cũng được.</p>
        </div>
      )}
      <div className="row" style={{ marginTop: 6 }}>
        {jsonUrl && (
          <a href={jsonUrl} download={`${fileBase}.json`}>
            ⬇ File cho điện thoại (.json)
          </a>
        )}
        {icsUrl && (
          <a href={icsUrl} download={`${fileBase}.ics`}>
            ⬇ Lịch nhắc giờ (.ics)
          </a>
        )}
      </div>
      <p className="small muted" style={{ marginBottom: 0 }}>
        File lịch: mỗi lượt săn báo trước 5 phút và 1 phút; mỗi bước kế hoạch báo đúng giờ. Trên iPhone nên mở lịch từ web app (nút &quot;Thêm vào Lịch&quot;).
      </p>
    </div>
  );
}
