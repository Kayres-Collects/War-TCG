import { useMemo } from 'react';
import { renderSVG } from 'uqr';

export default function QrCode({ value, label, className = 'w-48' }) {
  const src = useMemo(() => `data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(value, { border: 2, ecc: 'M' }))}`, [value]);
  return (
    <div className={`mx-auto rounded-3xl bg-white p-3 shadow-2xl shadow-blood-600/30 ${className}`}>
      <img src={src} alt={label} className="h-full w-full" />
    </div>
  );
}
