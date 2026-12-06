import { useEffect, useRef, useState } from 'react';
import { CameraOff, X } from 'lucide-react';
import { useBackClose } from '../hooks/useBackClose';

// Full-screen camera that calls onResult(text) with the first QR code it sees.
// Uses the browser's built-in BarcodeDetector when available, otherwise jsQR (needed on iPhone).
export default function QrScanner({ onResult, onClose }) {
  useBackClose(onClose);
  const videoRef = useRef(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let stream;
    let raf;
    let stopped = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      } catch {
        setError('Couldn’t open the camera. Allow camera access in your browser settings, or type the code instead.');
        return;
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      const video = videoRef.current;
      video.srcObject = stream;
      await video.play().catch(() => {});

      let detector = null;
      if ('BarcodeDetector' in window) {
        try {
          detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        } catch {
          detector = null;
        }
      }
      const jsQR = detector ? null : (await import('jsqr')).default;

      const scan = async () => {
        if (stopped) return;
        if (video.readyState >= 2 && video.videoWidth) {
          let text = null;
          if (detector) {
            const codes = await detector.detect(video).catch(() => []);
            text = codes[0]?.rawValue ?? null;
          } else {
            const scale = Math.min(1, 640 / video.videoWidth);
            canvas.width = video.videoWidth * scale;
            canvas.height = video.videoHeight * scale;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            text = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
          }
          if (text && !stopped) {
            navigator.vibrate?.(40);
            onResult(text);
            return;
          }
        }
        raf = requestAnimationFrame(scan);
      };
      scan();
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onResult]);

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-black animate-fade-in" role="dialog" aria-label="Scan QR code">
      <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="aspect-square w-[70vw] max-w-72 rounded-3xl border-4 border-white/90 shadow-[0_0_0_100vmax_rgba(0,0,0,0.55)]" />
      </div>
      <div className="relative flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <p className="text-sm font-bold text-white drop-shadow">Point at the host’s QR code</p>
        <button type="button" onClick={onClose} aria-label="Close scanner" className="rounded-full bg-black/60 p-2 text-white">
          <X className="h-6 w-6" />
        </button>
      </div>
      {error && (
        <div className="relative m-auto max-w-xs rounded-3xl bg-ink-900 p-5 text-center">
          <CameraOff className="mx-auto h-10 w-10 text-blood-400" />
          <p className="mt-2 text-sm text-zinc-300">{error}</p>
          <button type="button" onClick={onClose} className="mt-4 w-full rounded-2xl bg-ink-800 py-3 font-bold">
            Type the code
          </button>
        </div>
      )}
    </div>
  );
}
