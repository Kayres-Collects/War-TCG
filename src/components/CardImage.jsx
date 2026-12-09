import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { proxyUrl, thumbUrl } from '../lib/images';

// Self-hosted thumbnail first, image proxy as fallback, then a placeholder.
export default function CardImage({ card, priority = false, className = '' }) {
  const sources = [thumbUrl(card.img), proxyUrl(card.img, 240)].filter(Boolean);
  const [stage, setStage] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const failed = stage >= sources.length;

  const hasPosition = /\b(absolute|fixed|sticky)\b/.test(className);

  return (
    <div className={`${hasPosition ? '' : 'relative '}overflow-hidden ${loaded ? 'bg-ink-850' : 'skeleton'} ${className}`}>
      {!failed && (
        <img
          src={sources[stage]}
          alt={card.name}
          width={240}
          height={335}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            setStage((s) => s + 1);
          }}
          className={`block h-full w-full object-cover transition-[opacity,transform] duration-500 ease-smooth ${
            loaded ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.03]'
          }`}
        />
      )}
      {failed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-2 text-center text-zinc-500">
          <ImageOff className="h-5 w-5" />
          <span className="text-[10px] font-semibold leading-tight">{card.name}</span>
        </div>
      )}
    </div>
  );
}
