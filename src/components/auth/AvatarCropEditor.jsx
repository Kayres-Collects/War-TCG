import { useEffect, useRef, useState } from 'react';
import { Camera, Check, Loader2, Move, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { ErrorNote } from './fields';

const STAGE_SIZE = 272;
const CROP_SIZE = 244;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export default function AvatarCropEditor({ preview, busy, error, onCancel, onPickAnother, onSave }) {
  const { url, width, height } = preview;
  const baseScale = CROP_SIZE / Math.min(width, height);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const stageRef = useRef(null);
  const pointersRef = useRef(new Map());
  const gestureRef = useRef(null);
  const stateRef = useRef({ zoom: 1, pan: { x: 0, y: 0 } });

  useEffect(() => {
    stateRef.current = { zoom, pan };
  }, [zoom, pan]);

  const clampPan = (x, y, z) => {
    const rw = width * baseScale * z;
    const rh = height * baseScale * z;
    const maxX = Math.max(0, (rw - CROP_SIZE) / 2);
    const maxY = Math.max(0, (rh - CROP_SIZE) / 2);
    return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
  };

  const applyZoom = (nextRaw) => {
    const { zoom: curZoom, pan: curPan } = stateRef.current;
    const nextZoom = clamp(nextRaw, MIN_ZOOM, MAX_ZOOM);
    const ratio = nextZoom / curZoom;
    setZoom(nextZoom);
    setPan(clampPan(curPan.x * ratio, curPan.y * ratio, nextZoom));
  };

  // Attach non-passive wheel listener so mouse-wheel zooming on desktop doesn't scroll the sheet.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e) => {
      e.preventDefault();
      const delta = -e.deltaY * 0.002;
      applyZoom(stateRef.current.zoom + delta);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, baseScale]);

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setDragging(true);

    const pts = [...pointersRef.current.values()];
    const { zoom: curZoom, pan: curPan } = stateRef.current;
    if (pts.length === 1) {
      gestureRef.current = {
        mode: 'drag',
        startX: pts[0].x,
        startY: pts[0].y,
        basePan: curPan
      };
    } else if (pts.length >= 2) {
      const [a, b] = pts;
      gestureRef.current = {
        mode: 'pinch',
        startDist: Math.hypot(b.x - a.x, b.y - a.y) || 1,
        startMidX: (a.x + b.x) / 2,
        startMidY: (a.y + b.y) / 2,
        startZoom: curZoom,
        basePan: curPan
      };
    }
  };

  const onPointerMove = (e) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gestureRef.current;
    if (!g) return;

    const pts = [...pointersRef.current.values()];
    if (g.mode === 'pinch' && pts.length >= 2) {
      const [a, b] = pts;
      const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nextZoom = clamp(g.startZoom * (dist / g.startDist), MIN_ZOOM, MAX_ZOOM);
      const ratio = nextZoom / g.startZoom;
      const midDx = (a.x + b.x) / 2 - g.startMidX;
      const midDy = (a.y + b.y) / 2 - g.startMidY;
      setZoom(nextZoom);
      setPan(clampPan(g.basePan.x * ratio + midDx, g.basePan.y * ratio + midDy, nextZoom));
    } else if (g.mode === 'drag' && pts.length === 1) {
      const dx = pts[0].x - g.startX;
      const dy = pts[0].y - g.startY;
      setPan(clampPan(g.basePan.x + dx, g.basePan.y + dy, stateRef.current.zoom));
    }
  };

  const endPointer = (e) => {
    pointersRef.current.delete(e.pointerId);
    const pts = [...pointersRef.current.values()];
    if (pts.length === 1) {
      gestureRef.current = {
        mode: 'drag',
        startX: pts[0].x,
        startY: pts[0].y,
        basePan: stateRef.current.pan
      };
    } else if (pts.length === 0) {
      gestureRef.current = null;
      setDragging(false);
    }
  };

  const reset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleSave = () => {
    const totalScale = baseScale * zoom;
    const side = CROP_SIZE / totalScale;
    const sx = (width - side) / 2 - pan.x / totalScale;
    const sy = (height - side) / 2 - pan.y / totalScale;
    onSave({ sx, sy, side });
  };

  const rw = width * baseScale * zoom;
  const rh = height * baseScale * zoom;

  // Mini 36x36 preview transform matches the exact header avatar circle.
  const miniSize = 36;
  const miniRatio = miniSize / CROP_SIZE;

  return (
    <div className="space-y-4 pt-1">
      <div className="flex items-center justify-between gap-3">
        <div className="text-left">
          <h2 className="text-xl font-black tracking-tight text-white">Adjust photo</h2>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-zinc-400">
            <Move className="h-3.5 w-3.5 shrink-0 text-zinc-500" /> Drag to move · pinch or slide to zoom
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-full bg-ink-850 py-1 pl-1 pr-2.5 ring-1 ring-white/10">
          <div
            className="relative overflow-hidden rounded-full bg-ink-900 ring-1 ring-white/20"
            style={{ width: miniSize, height: miniSize }}
            aria-label="Avatar preview"
          >
            <img
              src={url}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none select-none"
              style={{
                width: rw * miniRatio,
                height: rh * miniRatio,
                left: '50%',
                top: '50%',
                transform: `translate(calc(-50% + ${pan.x * miniRatio}px), calc(-50% + ${pan.y * miniRatio}px))`
              }}
            />
          </div>
          <span className="text-[11px] font-bold text-zinc-400">Preview</span>
        </div>
      </div>

      {/* Interactive crop stage */}
      <div className="flex justify-center">
        <div
          ref={stageRef}
          data-no-sheet-swipe
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          style={{ width: STAGE_SIZE, height: STAGE_SIZE }}
          className={`relative overflow-hidden rounded-3xl bg-black ring-1 ring-white/15 select-none touch-none ${
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <img
            src={url}
            alt="Crop preview"
            draggable={false}
            className="pointer-events-none absolute max-w-none select-none"
            style={{
              width: rw,
              height: rh,
              left: '50%',
              top: '50%',
              transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`
            }}
          />

          {/* Circular vignette cutout mask */}
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div
              style={{
                width: CROP_SIZE,
                height: CROP_SIZE,
                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.65)'
              }}
              className={`relative rounded-full ring-2 transition-colors ${dragging ? 'ring-white/90' : 'ring-white/60'}`}
            >
              {/* Faint alignment crosshair while adjusting */}
              <div
                className={`absolute inset-0 overflow-hidden rounded-full transition-opacity duration-150 ${
                  dragging ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <span className="absolute inset-x-0 top-1/3 h-px bg-white/25" />
                <span className="absolute inset-x-0 top-2/3 h-px bg-white/25" />
                <span className="absolute inset-y-0 left-1/3 w-px bg-white/25" />
                <span className="absolute inset-y-0 left-2/3 w-px bg-white/25" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Zoom slider & quick controls */}
      <div className="space-y-2.5 rounded-2xl bg-ink-850/90 p-3.5 ring-1 ring-white/10">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => applyZoom(zoom - 0.2)}
            disabled={zoom <= MIN_ZOOM}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-ink-800 text-zinc-300 ring-1 ring-white/10 transition hover:text-white active:scale-95 disabled:opacity-40"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <input
            type="range"
            aria-label="Zoom level"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.02}
            value={zoom}
            onChange={(e) => applyZoom(Number(e.target.value))}
            className="h-2 flex-1 cursor-pointer accent-blood-500"
          />
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => applyZoom(zoom + 0.2)}
            disabled={zoom >= MAX_ZOOM}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-ink-800 text-zinc-300 ring-1 ring-white/10 transition hover:text-white active:scale-95 disabled:opacity-40"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <span className="w-10 shrink-0 text-right text-xs font-black tabular-nums text-zinc-300">
            {zoom.toFixed(1)}×
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={onPickAnother}
            disabled={busy}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-white disabled:opacity-40"
          >
            <Camera className="h-3.5 w-3.5" /> Choose another
          </button>
          <button
            type="button"
            onClick={reset}
            disabled={busy || (zoom === 1 && pan.x === 0 && pan.y === 0)}
            className="inline-flex items-center gap-1 text-xs font-bold text-zinc-400 hover:text-white disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>
      </div>

      <ErrorNote>{error}</ErrorNote>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="rounded-2xl bg-ink-800 py-3.5 text-sm font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98] disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleSave}
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3.5 text-sm font-black text-white shadow-lg shadow-blood-600/35 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {busy ? 'Saving…' : 'Save photo'}
        </button>
      </div>
    </div>
  );
}
