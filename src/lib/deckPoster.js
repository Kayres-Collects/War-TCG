// Renders a signature War TCG high-resolution shareable PNG deck poster on an offscreen HTML5 canvas.
// Matches the player's active War TCG theme (accent palette + matching theme logo), includes builder
// avatar & username, War TCG themed ×N badges, Bento analytics cards (Cost Curve, Card & Color Split,
// Counter Power), optional scannable QR code, and estimated deck value.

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
  ctx.fillStyle = '#09090b';
  ctx.fillRect(x, y, w, h);
  if (img) {
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  ctx.restore();
}

function drawTacticalGrid(ctx, W, H, accentMid) {
  ctx.save();
  // Subtle technical dot-grid across top banner area
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let y = 24; y < 380; y += 28) {
    for (let x = 24; x < W; x += 28) {
      ctx.fillRect(x, y, 2, 2);
    }
  }
  // Crisp War TCG top accent bar
  const barGrad = ctx.createLinearGradient(0, 0, W, 0);
  barGrad.addColorStop(0, accentMid);
  barGrad.addColorStop(0.55, `${accentMid}aa`);
  barGrad.addColorStop(1, 'rgba(255,255,255,0.06)');
  ctx.fillStyle = barGrad;
  ctx.fillRect(0, 0, W, 6);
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
  legalBadge,
  cardFlags,
  deckValueLabel,
  builderName,
  builderPhoto,
  theme,
  qrDataUrl,
  shareCode,
  logoSrc,
  siteLabel
}) {
  const accentLight = theme?.swatches?.[0] || '#ff4d4d';
  const accentMid = theme?.swatches?.[1] || '#ef2b2d';
  const accentDark = theme?.swatches?.[2] || '#9b0f16';
  const surfaceBg = theme?.surface || '#111113';
  const baseBg = theme?.metaColor || '#09090b';

  const W = 1440;
  const PAD = 56;
  const COLS = 6;
  const GAP = 18;
  const trayPad = 24;
  const cardW = Math.floor((W - PAD * 2 - trayPad * 2 - GAP * (COLS - 1)) / COLS);
  const cardH = Math.round((cardW * 88) / 63);
  const rows = Math.max(1, Math.ceil(entries.length / COLS));

  const headerH = 296;
  const trayTop = PAD + headerH + 28;
  const trayH = trayPad * 2 + rows * cardH + Math.max(0, rows - 1) * GAP;
  const bentoTop = trayTop + trayH + 28;
  const bentoH = 212;
  const footerH = 60;
  const H = bentoTop + bentoH + footerH + 20;

  const [leaderImg, qrImg, logoImg, avatarImg, tcgLogoImg, ...cardImgs] = await Promise.all([
    loadCardBitmap(leaderShown || leader),
    loadImg(qrDataUrl),
    loadImg(logoSrc),
    loadImg(builderPhoto),
    deckValueLabel ? loadImg(`${import.meta.env.BASE_URL}tcgplayer-logo.png`) : Promise.resolve(null),
    ...entries.map((e) => loadCardBitmap(e.card))
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // War TCG obsidian canvas with active theme ambient glow
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, surfaceBg);
  bgGrad.addColorStop(0.35, baseBg);
  bgGrad.addColorStop(1, '#060608');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const glow1 = ctx.createRadialGradient(180, 160, 20, 180, 160, 560);
  glow1.addColorStop(0, `${accentMid}33`);
  glow1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(W - 220, H - 200, 10, W - 220, H - 200, 480);
  glow2.addColorStop(0, `${accentDark}28`);
  glow2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  drawTacticalGrid(ctx, W, H, accentMid);

  // ---- Header Card (War TCG glass hero banner) ----
  roundRectPath(ctx, PAD, PAD, W - PAD * 2, headerH, 28);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Framed Leader Card on the left
  const leadH = headerH - 36;
  const leadW = Math.round((leadH * 63) / 88);
  const leadX = PAD + 20;
  const leadY = PAD + 18;

  drawCoverImage(ctx, leaderImg, leadX, leadY, leadW, leadH, 16);
  ctx.strokeStyle = `${accentLight}99`;
  ctx.lineWidth = 3;
  roundRectPath(ctx, leadX, leadY, leadW, leadH, 16);
  ctx.stroke();

  // LEADER tag at bottom-center of leader card
  roundRectPath(ctx, leadX + 12, leadY + leadH - 32, 78, 22, 7);
  ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
  ctx.fill();
  ctx.strokeStyle = `${accentLight}99`;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = accentLight;
  ctx.font = '900 11px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LEADER', leadX + 51, leadY + leadH - 21);

  const drawFlagPill = (x, y, flag) => {
    const spec =
      flag === 'banned'
        ? { text: 'BANNED', bg: 'rgba(220, 38, 38, 0.95)', fg: '#ffffff', w: 68 }
        : flag === 'pair'
          ? { text: 'PAIR BAN', bg: 'rgba(249, 115, 22, 0.95)', fg: '#ffffff', w: 76 }
          : flag === 'restricted'
            ? { text: 'LIMIT 1', bg: 'rgba(220, 38, 38, 0.95)', fg: '#ffffff', w: 64 }
            : flag === 'rotated'
              ? { text: 'BLOCK 1', bg: 'rgba(9, 9, 11, 0.88)', fg: '#fcd34d', stroke: 'rgba(251, 191, 36, 0.65)', w: 68 }
              : null;
    if (!spec) return;
    roundRectPath(ctx, x, y, spec.w, 22, 6);
    ctx.fillStyle = spec.bg;
    ctx.fill();
    if (spec.stroke) {
      ctx.strokeStyle = spec.stroke;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.fillStyle = spec.fg;
    ctx.font = '900 11px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.text, x + spec.w / 2, y + 11);
  };

  const leaderFlag = cardFlags?.get?.(leader?.id) ?? null;
  if (leaderShown?.isLeaked) {
    roundRectPath(ctx, leadX + 10, leadY + 10, 74, 24, 7);
    ctx.fillStyle = 'rgba(217, 70, 239, 0.95)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12px system-ui, -apple-system, sans-serif';
    ctx.fillText('LEAKED', leadX + 47, leadY + 22);
  } else if (leaderFlag) {
    drawFlagPill(leadX + 10, leadY + 10, leaderFlag);
  }

  // Right QR card inside hero banner
  const qrCardW = qrImg ? 204 : 0;
  const qrCardX = W - PAD - 20 - qrCardW;
  const infoX = leadX + leadW + 34;
  const maxTitleW = qrImg ? qrCardX - infoX - 28 : W - PAD - 24 - infoX;

  // Top brand badge: Theme Logo + WAR TCG DECK SHEET
  let brandCursor = infoX;
  if (logoImg) {
    ctx.drawImage(logoImg, brandCursor, leadY + 4, 34, 34);
    brandCursor += 44;
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('WAR', brandCursor, leadY + 21);
  const warW = ctx.measureText('WAR').width;
  ctx.fillStyle = accentLight;
  ctx.fillText(' TCG', brandCursor + warW, leadY + 21);
  const tcgW = ctx.measureText(' TCG').width;
  ctx.fillStyle = '#71717a';
  ctx.font = '800 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('  ·  DECK SHEET', brandCursor + warW + tcgW, leadY + 21);

  // Big bold modern sans-serif deck title
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 50px system-ui, -apple-system, sans-serif';
  const displayTitle = name?.trim() || leader?.name || 'War TCG Deck';
  ctx.fillText(displayTitle, infoX, leadY + 102, maxTitleW);

  // Leader line + Builder credit
  let subY = leadY + 138;
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  const leaderLine = leader ? `${leader.name}  ·  ${leader.baseId}` : '';
  if (leaderLine) {
    ctx.fillText(leaderLine, infoX, subY, maxTitleW);
    subY += 38;
  }

  // Builder avatar + username chip
  if (builderName) {
    const chipH = 34;
    ctx.font = '700 15px system-ui, -apple-system, sans-serif';
    const labelText = `Built by ${builderName}`;
    const chipW = Math.ceil(ctx.measureText(labelText).width) + 52;
    roundRectPath(ctx, infoX, subY - 24, chipW, chipH, 17);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const avCx = infoX + 18;
    const avCy = subY - 7;
    const avR = 12;
    ctx.save();
    ctx.beginPath();
    ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
    ctx.clip();
    if (avatarImg) {
      const s = Math.max((avR * 2) / avatarImg.naturalWidth, (avR * 2) / avatarImg.naturalHeight);
      const dw = avatarImg.naturalWidth * s;
      const dh = avatarImg.naturalHeight * s;
      ctx.drawImage(avatarImg, avCx - dw / 2, avCy - dh / 2, dw, dh);
    } else {
      const avGrad = ctx.createLinearGradient(avCx - avR, avCy - avR, avCx + avR, avCy + avR);
      avGrad.addColorStop(0, accentMid);
      avGrad.addColorStop(1, accentDark);
      ctx.fillStyle = avGrad;
      ctx.fillRect(avCx - avR, avCy - avR, avR * 2, avR * 2);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(builderName[0].toUpperCase(), avCx, avCy + 1);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
    ctx.strokeStyle = `${accentMid}aa`;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#e4e4e7';
    ctx.font = '700 15px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, infoX + 38, subY - 7);
    subY += 30;
  }

  // Bottom stat chips in hero header
  const chips = [
    { text: `${total} / 50 Cards`, bg: `${accentMid}2a`, stroke: `${accentLight}88`, color: '#ffffff' }
  ];
  if (deckValueLabel) {
    chips.push({
      text: `TCGplayer · ${deckValueLabel}`,
      bg: '#2563eb',
      stroke: 'rgba(147, 197, 253, 0.55)',
      color: '#ffffff',
      icon: tcgLogoImg
    });
  }
  if (legalBadge?.label) {
    const legalStyles = {
      emerald: { bg: 'rgba(16, 185, 129, 0.16)', stroke: 'rgba(52, 211, 153, 0.5)', color: '#6ee7b7' },
      amber: { bg: 'rgba(245, 158, 11, 0.16)', stroke: 'rgba(251, 191, 36, 0.55)', color: '#fde68a' },
      red: { bg: 'rgba(239, 68, 68, 0.22)', stroke: 'rgba(248, 113, 113, 0.6)', color: '#fecaca' },
      orange: { bg: 'rgba(249, 115, 22, 0.22)', stroke: 'rgba(251, 146, 60, 0.6)', color: '#fed7aa' },
      zinc: { bg: 'rgba(255, 255, 255, 0.06)', stroke: 'rgba(255, 255, 255, 0.16)', color: '#d4d4d8' }
    };
    const st = legalStyles[legalBadge.tone] || legalStyles.zinc;
    chips.push({ text: legalBadge.shortLabel || legalBadge.label, ...st });
  }
  if (leader?.colors?.length) {
    chips.push({
      text: leader.colors.join(' / '),
      bg: 'rgba(255,255,255,0.06)',
      stroke: 'rgba(255,255,255,0.14)',
      color: '#e4e4e7',
      dots: leader.colors
    });
  }
  if (setTag) {
    chips.push({ text: setTag, bg: 'rgba(255,255,255,0.06)', stroke: 'rgba(255,255,255,0.14)', color: '#e4e4e7' });
  }
  if (hasLeaked) {
    chips.push({
      text: 'Includes Leaked',
      bg: 'rgba(217, 70, 239, 0.18)',
      stroke: 'rgba(232, 121, 249, 0.5)',
      color: '#f5d0fe'
    });
  }

  let chipX = infoX;
  const chipY = leadY + leadH - 38;
  ctx.font = '800 15px system-ui, -apple-system, sans-serif';
  for (const ch of chips) {
    const dotSpace = ch.dots ? ch.dots.length * 14 + 6 : 0;
    const iconSpace = ch.icon ? 26 : 0;
    const cw = Math.ceil(ctx.measureText(ch.text).width) + 28 + dotSpace + iconSpace;
    const chH = 34;
    if (chipX + cw > infoX + maxTitleW) break;
    roundRectPath(ctx, chipX, chipY, cw, chH, 11);
    ctx.fillStyle = ch.bg;
    ctx.fill();
    ctx.strokeStyle = ch.stroke;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    let tx = chipX + 14;
    if (ch.icon) {
      const box = 20;
      const by = chipY + (chH - box) / 2;
      roundRectPath(ctx, tx - 2, by, box, box, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.drawImage(ch.icon, tx, by + 2, box - 4, box - 4);
      tx += 24;
    }
    if (ch.dots) {
      for (const col of ch.dots) {
        ctx.beginPath();
        ctx.arc(tx + 4, chipY + chH / 2, 5, 0, Math.PI * 2);
        ctx.fillStyle = COLOR_HEX[col] || '#94a3b8';
        ctx.fill();
        tx += 14;
      }
      tx += 4;
    }
    ctx.fillStyle = ch.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch.text, tx, chipY + chH / 2 + 1);
    chipX += cw + 10;
  }

  // Right QR panel
  if (qrImg) {
    const qrY = leadY + 6;
    const qrPanelH = leadH - 12;
    roundRectPath(ctx, qrCardX, qrY, qrCardW, qrPanelH, 20);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fill();
    ctx.strokeStyle = `${accentMid}55`;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const qrBox = 160;
    const qbx = qrCardX + (qrCardW - qrBox) / 2;
    const qby = qrY + 16;
    roundRectPath(ctx, qbx, qby, qrBox, qrBox, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.drawImage(qrImg, qbx + 10, qby + 10, qrBox - 20, qrBox - 20);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillText('SCAN IN WAR TCG', qrCardX + qrCardW / 2, qby + qrBox + 26);
    if (shareCode) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 18px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(shareCode, qrCardX + qrCardW / 2, qby + qrBox + 50);
    }
  }

  // ---- Card Grid Tray ----
  roundRectPath(ctx, PAD, trayTop, W - PAD * 2, trayH, 26);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  entries.forEach((e, idx) => {
    const col = idx % COLS;
    const row = Math.floor(idx / COLS);
    const x = PAD + trayPad + col * (cardW + GAP);
    const y = trayTop + trayPad + row * (cardH + GAP);
    const flag = cardFlags?.get?.(e.id) ?? null;

    drawCoverImage(ctx, cardImgs[idx], x, y, cardW, cardH, 14);
    ctx.strokeStyle =
      flag === 'banned' || flag === 'restricted'
        ? 'rgba(239, 68, 68, 0.9)'
        : flag === 'pair'
          ? 'rgba(249, 115, 22, 0.9)'
          : 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = flag === 'banned' || flag === 'restricted' || flag === 'pair' ? 3 : 1.8;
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
    } else if (flag) {
      drawFlagPill(x + 8, y + 8, flag);
    }

    // War TCG themed angled/pill quantity badge in bottom-right corner
    const bw = 54;
    const bh = 34;
    const bx = x + cardW - bw - 8;
    const by = y + cardH - bh - 8;
    const bGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
    bGrad.addColorStop(0, accentLight);
    bGrad.addColorStop(1, accentDark);
    roundRectPath(ctx, bx, by, bw, bh, 10);
    ctx.fillStyle = bGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(9, 9, 11, 0.92)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = theme?.id === 'gold' ? '#09090b' : '#ffffff';
    ctx.font = '900 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`×${e.qty}`, bx + bw / 2, by + bh / 2 + 1);
  });

  // ---- Bottom War TCG Bento Analytics Row (3 distinct glass cards) ----
  const bGap = 20;
  const b1W = 560;
  const b2W = 390;
  const b3W = W - PAD * 2 - b1W - b2W - bGap * 2;
  const b1X = PAD;
  const b2X = b1X + b1W + bGap;
  const b3X = b2X + b2W + bGap;

  const drawBentoBox = (bx, bw, title, badgeText) => {
    roundRectPath(ctx, bx, bentoTop, bw, bentoH, 22);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '800 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(title, bx + 22, bentoTop + 34);

    if (badgeText) {
      ctx.font = '800 13px system-ui, -apple-system, sans-serif';
      const tw = Math.ceil(ctx.measureText(badgeText).width) + 20;
      roundRectPath(ctx, bx + bw - 22 - tw, bentoTop + 16, tw, 26, 8);
      ctx.fillStyle = `${accentMid}26`;
      ctx.fill();
      ctx.strokeStyle = `${accentLight}66`;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = accentLight;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, bx + bw - 22 - tw / 2, bentoTop + 29);
    }
  };

  // Bento 1: Cost Curve in active War TCG theme gradient
  drawBentoBox(b1X, b1W, 'COST CURVE', `AVG ${avgCost.toFixed(1)}`);
  const barBaseY = bentoTop + 162;
  const maxBarH = 82;
  const maxCurve = Math.max(1, ...curve);
  const innerW = b1W - 44;
  const slotW = innerW / 11;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(b1X + 22, barBaseY + 1);
  ctx.lineTo(b1X + b1W - 22, barBaseY + 1);
  ctx.stroke();

  curve.forEach((n, i) => {
    const cx = b1X + 22 + i * slotW + slotW / 2;
    const bw = Math.floor(slotW * 0.66);
    if (n > 0) {
      const bh = Math.max(8, Math.round((n / maxCurve) * maxBarH));
      const g = ctx.createLinearGradient(0, barBaseY - bh, 0, barBaseY);
      g.addColorStop(0, accentLight);
      g.addColorStop(1, accentDark);
      roundRectPath(ctx, cx - bw / 2, barBaseY - bh, bw, bh, 6);
      ctx.fillStyle = g;
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 14px system-ui, -apple-system, sans-serif';
      ctx.fillText(String(n), cx, barBaseY - bh - 7);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#71717a';
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(i === 10 ? '10+' : String(i), cx, barBaseY + 22);
  });

  // Bento 2: Card Types (3 mini tiles) + Stacked Color Bar
  drawBentoBox(b2X, b2W, 'CARD BREAKDOWN', null);
  const typeTiles = [
    ['Characters', types.Character ?? 0],
    ['Events', types.Event ?? 0],
    ['Stages', types.Stage ?? 0]
  ];
  const tileGap = 10;
  const tileW = Math.floor((b2W - 44 - tileGap * 2) / 3);
  typeTiles.forEach(([lbl, val], idx) => {
    const tx = b2X + 22 + idx * (tileW + tileGap);
    const ty = bentoTop + 52;
    roundRectPath(ctx, tx, ty, tileW, 74, 14);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(val), tx + tileW / 2, ty + 42);
    ctx.fillStyle = '#71717a';
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(lbl, tx + tileW / 2, ty + 62);
  });

  // Stacked proportional color bar
  const barX = b2X + 22;
  const barY = bentoTop + 146;
  const barW = b2W - 44;
  const colorTotal = Math.max(1, colorCounts.reduce((s, c) => s + c.count, 0));
  ctx.save();
  roundRectPath(ctx, barX, barY, barW, 12, 6);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(barX, barY, barW, 12);
  let curX = barX;
  for (const item of colorCounts) {
    const segW = Math.round((item.count / colorTotal) * barW);
    ctx.fillStyle = COLOR_HEX[item.color] || '#94a3b8';
    ctx.fillRect(curX, barY, segW + 1, 12);
    curX += segW;
  }
  ctx.restore();

  let legX = barX;
  ctx.font = '700 13px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const item of colorCounts) {
    ctx.beginPath();
    ctx.arc(legX + 5, barY + 28, 5, 0, Math.PI * 2);
    ctx.fillStyle = COLOR_HEX[item.color] || '#94a3b8';
    ctx.fill();
    ctx.fillStyle = '#d4d4d8';
    const text = `${item.color} ${item.count}`;
    ctx.fillText(text, legX + 15, barY + 29);
    legX += Math.ceil(ctx.measureText(text).width) + 28;
  }

  // Bento 3: Counter Power breakdown
  const totalCounters = (counters.c1000 || 0) + (counters.c2000 || 0);
  drawBentoBox(b3X, b3W, 'COUNTER POWER', `${totalCounters} TOTAL`);
  const cRows = [
    { label: '+2000 Counter', count: counters.c2000, hex: '#34d399' },
    { label: '+1000 Counter', count: counters.c1000, hex: '#38bdf8' },
    { label: 'No Counter', count: counters.none, hex: '#52525b' }
  ];
  let cy = bentoTop + 62;
  const denom = Math.max(1, total);
  for (const row of cRows) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#d4d4d8';
    ctx.font = '700 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(row.label, b3X + 22, cy + 12);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(row.count), b3X + b3W - 22, cy + 12);

    const trackW = b3W - 44;
    roundRectPath(ctx, b3X + 22, cy + 20, trackW, 8, 4);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    if (row.count > 0) {
      roundRectPath(ctx, b3X + 22, cy + 20, Math.max(8, Math.round((row.count / denom) * trackW)), 8, 4);
      ctx.fillStyle = row.hex;
      ctx.fill();
    }
    cy += 46;
  }

  // ---- Minimal Footer Strip ----
  const footY = H - 28;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#71717a';
  ctx.font = '700 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Theme: ${theme?.name || 'War TCG'}`, PAD, footY);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#71717a';
  ctx.font = '700 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(siteLabel || 'War TCG', W - PAD, footY);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not export deck image.'))),
      'image/png'
    );
  });
}
