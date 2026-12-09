// Scans the PC's QR codes with the phone camera (getUserMedia + bundled jsQR: no remote code, spec C7).
// Frames are decoded on this device and never leave it.

import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';
import { BundleError, QrCollector } from '@/core/bundle';

const SCAN_EVERY_MS = 120;
const MAX_SIDE = 720;

export function Scanner({ onEncoded, onClose }: { onEncoded: (encoded: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState('Đang mở camera…');
  const [error, setError] = useState<string>();
  const [progress, setProgress] = useState<{ have: number; total: number }>();
  const done = useRef(onEncoded);
  done.current = onEncoded;

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let stopped = false;
    const collector = new QrCollector();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let last = '';

    const scan = () => {
      const v = video.current;
      if (!v || !ctx || v.readyState < 2 || !v.videoWidth) return;
      const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
      canvas.width = Math.round(v.videoWidth * scale);
      canvas.height = Math.round(v.videoHeight * scale);
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
      if (!code?.data || code.data === last) return;
      last = code.data;
      try {
        const r = collector.add(code.data);
        setError(undefined);
        setProgress({ have: r.have, total: r.total });
        if (r.complete) {
          stopped = true;
          clearInterval(timer);
          done.current(r.complete);
        }
      } catch (e) {
        setError(e instanceof BundleError ? e.message : 'Không đọc được mã này.');
      }
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Trình duyệt này không cho dùng camera. Dùng cách "Mở tệp" hoặc "Dán chữ" bên dưới.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        setStatus('Hướng camera vào mã QR trên màn hình máy tính');
        timer = setInterval(scan, SCAN_EVERY_MS);
      } catch {
        setError('Không mở được camera. Cho phép camera trong Cài đặt → Safari → Camera, hoặc dùng "Mở tệp".');
      }
    })();

    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="card scanner">
      <video ref={video} playsInline muted aria-label="Camera" />
      <div className="row" style={{ marginTop: 8 }}>
        <div className="grow small">
          {error ? <span className="bad">{error}</span> : status}
          {progress && progress.total > 1 && (
            <div>
              <b>
                Đã nhận {progress.have}/{progress.total} mã
              </b>{' '}
              – máy tính tự chuyển mã, cứ giữ yên camera.
            </div>
          )}
        </div>
        <button type="button" onClick={onClose}>
          Đóng
        </button>
      </div>
    </div>
  );
}
