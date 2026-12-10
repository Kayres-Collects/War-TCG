// Renders a crisp high-resolution shareable PNG deck poster on an offscreen HTML5 canvas
// matching the Deck View screen (Leader + Title + QR code, 6-column card grid with ×N badges,
// Cost Curve, Color breakdown, Types & Counter breakdown, and War TCG footer).

import { proxyUrl, thumbUrl } from './images';

const COLOR_HEX = {
  Red: '#ef4444',
  Green: '#10b981',
  Blue: '#38bdf8',
  Purple: '#a855f7',
  Black: '#71717a',
  Yellow: '#fbbf24'
};

function loadImg(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadCardBitmap(card) {
  if (!card?.img) return null;
  if (card.img.startsWith('data:') || card.img.startsWith('blob:')) {
    return loadImg(card.img);
  }
  const local = thumbUrl(card.img);
  if (local) {
    const img = await loadImg(local);
    if (img) return img;
  }
  return loadImg(proxyUrl(card.img, 420));
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCoverImage(ctx, img, x, y, w, h, r) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.fillStyle = '#090d16';
  ctx.fillRect(x, y, w, h);
  if (img) {
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  ctx.restore();
}

function drawCompassWatermark(ctx, cx, cy, radius) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    const inner = i % 4 === 0 ? radius * 0.62 : radius * 0.78;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * radius * 0.96, cy + Math.sin(a) * radius * 0.96);
    ctx.stroke();
  }
  ctx.restore();
}

export async function renderDeckPosterBlob({
  name,
  leader,
  leaderShown,
  entries,
  total,
  curve,
  avgCost,
  colorCounts,
  types,
  counters,
  setTag,
  hasLeaked,
  qrDataUrl,
  shareCode,
  logoSrc,
  siteLabel
}) {
  const W = 1440;
  const PAD = 68;
  const COLS = 6;
  const GAP = 20;
  const cardW = Math.floor((W - PAD * 2 - GAP * (COLS - 1)) / COLS);
  const cardH = Math.round((cardW * 88) / 63);
  const rows = Math.max(1, Math.ceil(entries.length / COLS));

  const headerH = 290;
  const gridTop = PAD + headerH + 34;
  const gridH = rows * cardH + Math.max(0, rows - 1) * GAP;
  const statsTop = gridTop + gridH + 46;
  const statsH = 195;
  const footerH = 74;
  const H = statsTop + statsH + footerH + 36;

  // Load all card art, leader art, QR code, and logo in parallel.
  const [leaderImg, qrImg, logoImg, ...cardImgs] = await Promise.all([
    loadCardBitmap(leaderShown || leader),
    loadImg(qrDataUrl),
    loadImg(logoSrc),
    ...entries.map((e) => loadCardBitmap(e.card))
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Deep obsidian-navy background with subtle top-left leader glow
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#0f1626');
  bgGrad.addColorStop(0.45, '#0b101b');
  bgGrad.addColorStop(1, '#080c15');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const primaryHex = COLOR_HEX[leader?.colors?.[0]] || '#dc2626';
  const glow = ctx.createRadialGradient(220, 180, 20, 220, 180, 560);
  glow.addColorStop(0, `${primaryHex}2b`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Faint compass rose watermark in bottom-right
  drawCompassWatermark(ctx, W - 150, H - 150, 290);

  // ---- Header: Leader Card + Title + Pills + QR Code ----
  const leadW = 198;
  const leadH = Math.round((leadW * 88) / 63);
  const leadX = PAD;
  const leadY = PAD;

  drawCoverImage(ctx, leaderImg, leadX, leadY, leadW, leadH, 16);
  ctx.strokeStyle = 'rgba(234, 198, 122, 0.55)';
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, leadX, leadY, leadW, leadH, 16);
  ctx.stroke();

  if (leaderShown?.isLeaked) {
    roundRectPath(ctx, leadX + 10, leadY + 10, 74, 24, 7);
    ctx.fillStyle = 'rgba(217, 70, 239, 0.95)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LEAKED', leadX + 47, leadY + 22);
  }

  // Center title block
  const infoX = leadX + leadW + 36;
  const qrSize = 184;
  const qrX = W - PAD - qrSize;
  const maxTitleW = qrImg ? qrX - infoX - 36 : W - PAD - infoX;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#d4b26a';
  ctx.fillRect(infoX, leadY + 26, 26, 2);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('WAR TCG  ·  ONE PIECE CARD GAME', infoX + 36, leadY + 32);

  // Deck / Leader title
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 54px Georgia, "Times New Roman", serif';
  const displayTitle = name?.trim() || leader?.name || 'War TCG Deck';
  ctx.fillText(displayTitle, infoX, leadY + 102, maxTitleW);

  // Leader subtitle (if deck has a custom name different from leader name)
  let metaY = leadY + 144;
  if (leader?.name && displayTitle.toLowerCase() !== leader.name.toLowerCase()) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${leader.name} (${leader.baseId})`, infoX, metaY, maxTitleW);
    metaY += 34;
  }

  // Color dots + card count
  let dotX = infoX + 8;
  for (const col of leader?.colors || []) {
    ctx.beginPath();
    ctx.arc(dotX, metaY - 6, 8, 0, Math.PI * 2);
    ctx.fillStyle = COLOR_HEX[col] || '#94a3b8';
    ctx.fill();
    dotX += 22;
  }
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${total} cards`, dotX + 6, metaY);

  // Gold-outlined metadata pills (Standard, Set tag, Leaked)
  const pills = [];
  pills.push({ text: 'Standard', stroke: 'rgba(234, 198, 122, 0.5)', fill: 'rgba(234, 198, 122, 0.08)', color: '#f3d58d' });
  if (setTag) {
    pills.push({ text: setTag, stroke: 'rgba(234, 198, 122, 0.5)', fill: 'rgba(234, 198, 122, 0.08)', color: '#f3d58d' });
  }
  if (hasLeaked) {
    pills.push({ text: 'Includes Leaked', stroke: 'rgba(232, 121, 249, 0.6)', fill: 'rgba(217, 70, 239, 0.18)', color: '#f5d0fe' });
  }
  let pillX = infoX;
  const pillY = metaY + 24;
  ctx.font = '700 17px system-ui, -apple-system, sans-serif';
  for (const p of pills) {
    const pw = Math.ceil(ctx.measureText(p.text).width) + 32;
    const ph = 36;
    roundRectPath(ctx, pillX, pillY, pw, ph, 18);
    ctx.fillStyle = p.fill;
    ctx.fill();
    ctx.strokeStyle = p.stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = p.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, pillX + pw / 2, pillY + ph / 2 + 1);
    pillX += pw + 12;
  }

  // Right QR card
  if (qrImg) {
    roundRectPath(ctx, qrX, leadY, qrSize, qrSize, 18);
    ctx.fillStyle = '#fffdf7';
    ctx.fill();
    ctx.strokeStyle = 'rgba(234, 198, 122, 0.65)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.drawImage(qrImg, qrX + 12, leadY + 12, qrSize - 24, qrSize - 24);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.fillText('Scan to open this deck', qrX + qrSize / 2, leadY + qrSize + 26);
    if (shareCode) {
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '800 16px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(shareCode, qrX + qrSize / 2, leadY + qrSize + 48);
    }
  }

  // ---- Card Grid (6 columns) ----
  entries.forEach((e, idx) => {
    const col = idx % COLS;
    const row = Math.floor(idx / COLS);
    const x = PAD + col * (cardW + GAP);
    const y = gridTop + row * (cardH + GAP);

    drawCoverImage(ctx, cardImgs[idx], x, y, cardW, cardH, 14);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, x, y, cardW, cardH, 14);
    ctx.stroke();

    if (e.card?.isLeaked) {
      roundRectPath(ctx, x + 8, y + 8, 66, 22, 6);
      ctx.fillStyle = 'rgba(217, 70, 239, 0.95)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 11px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LEAKED', x + 41, y + 19);
    }

    // Bottom-right circular ×N quantity badge (iconic black circle + gold ring)
    const badgeR = 26;
    const bx = x + cardW - badgeR - 8;
    const by = y + cardH - badgeR - 8;
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 14, 24, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(234, 198, 122, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`×${e.qty}`, bx, by + 1);
    ctx.restore();
  });

  // ---- Bottom Analytics Row (Cost Curve | Colors | Types & Counter) ----
  const col1X = PAD;
  const col1W = 490;
  const col2X = col1X + col1W + 64;
  const col2W = 340;
  const col3X = col2X + col2W + 64;

  // 1) Cost Curve
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('COST CURVE', col1X, statsTop + 18);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 16px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Avg. ${avgCost.toFixed(1)}`, col1X + col1W, statsTop + 18);

  const barBaseY = statsTop + 128;
  const maxBarH = 74;
  const maxCurve = Math.max(1, ...curve);
  const slotW = col1W / 11;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(col1X, barBaseY + 1);
  ctx.lineTo(col1X + col1W, barBaseY + 1);
  ctx.stroke();

  curve.forEach((n, i) => {
    const cx = col1X + i * slotW + slotW / 2;
    const bw = Math.floor(slotW * 0.68);
    if (n > 0) {
      const bh = Math.max(8, Math.round((n / maxCurve) * maxBarH));
      const grad = ctx.createLinearGradient(0, barBaseY - bh, 0, barBaseY);
      grad.addColorStop(0, '#f3d58d');
      grad.addColorStop(1, '#c89b4b');
      roundRectPath(ctx, cx - bw / 2, barBaseY - bh, bw, bh, 5);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(String(n), cx, barBaseY - bh - 8);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748b';
    ctx.font = '600 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(i === 10 ? '10+' : String(i), cx, barBaseY + 22);
  });

  // 2) Colors
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('COLORS', col2X, statsTop + 18);

  let cy = statsTop + 56;
  const maxColor = Math.max(1, ...colorCounts.map((c) => c.count));
  for (const item of colorCounts) {
    ctx.beginPath();
    ctx.arc(col2X + 7, cy - 5, 6, 0, Math.PI * 2);
    ctx.fillStyle = COLOR_HEX[item.color] || '#94a3b8';
    ctx.fill();

    const trackX = col2X + 24;
    const trackW = col2W - 70;
    roundRectPath(ctx, trackX, cy - 10, trackW, 10, 5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();

    const fillW = Math.max(10, Math.round((item.count / maxColor) * trackW));
    roundRectPath(ctx, trackX, cy - 10, fillW, 10, 5);
    ctx.fillStyle = COLOR_HEX[item.color] || '#94a3b8';
    ctx.fill();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(item.count), col2X + col2W, cy);
    cy += 34;
  }

  // 3) Types & Counter
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('TYPES  ·  COUNTER', col3X, statsTop + 18);

  const statRows = [
    [types.Character ?? 0, 'Character'],
    [types.Event ?? 0, 'Event'],
    [types.Stage ?? 0, 'Stage'],
    null,
    [counters.c1000, '+1000'],
    [counters.c2000, '+2000'],
    [counters.none, 'No counter']
  ];
  let sy = statsTop + 48;
  for (const row of statRows) {
    if (!row) {
      sy += 12;
      continue;
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 17px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(row[0]), col3X + 34, sy);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 17px system-ui, -apple-system, sans-serif';
    ctx.fillText(row[1], col3X + 48, sy);
    sy += 24;
  }

  // ---- Footer Brand Strip ----
  const footY = H - 56;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, footY - 26);
  ctx.lineTo(W - PAD, footY - 26);
  ctx.stroke();

  if (logoImg) {
    ctx.drawImage(logoImg, PAD, footY - 14, 38, 38);
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 22px Georgia, "Times New Roman", serif';
  ctx.fillText('WAR TCG', PAD + (logoImg ? 48 : 0), footY + 6);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.font = '600 17px system-ui, -apple-system, sans-serif';
  ctx.fillText(siteLabel || 'War TCG', W - PAD, footY + 6);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not export deck image.'))),
      'image/png'
    );
  });
}
