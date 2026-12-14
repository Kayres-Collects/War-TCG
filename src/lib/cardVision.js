// Admin-only Google AI Studio (Gemini Vision) OPTCG card reader.
// The admin's personal API key is stored ONLY in their own browser's localStorage (never in Git or Firestore).
import { proxyUrl } from './images';

export const GEMINI_KEY_STORAGE = 'war-tcg:admin-gemini-key';
export const GEMINI_MODEL_STORAGE = 'war-tcg:admin-gemini-model-v2';

export const GEMINI_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Recommended · Free tier)' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash (Highest accuracy)' },
  { id: 'gemini-3.0-flash', label: 'Gemini 3.0 Flash' }
];

const VALID_CATEGORIES = new Set(['Leader', 'Character', 'Event', 'Stage', 'DON!!']);
const VALID_RARITIES = new Set(['L', 'C', 'UC', 'R', 'SR', 'SEC', 'SP', 'TR', 'P', 'DON!!']);
const VALID_COLORS = new Set(['Red', 'Green', 'Blue', 'Purple', 'Black', 'Yellow']);
const VALID_ATTRIBUTES = new Set(['Strike', 'Slash', 'Ranged', 'Special', 'Wisdom']);

export function getSavedGeminiKey() {
  try {
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function saveGeminiKey(key) {
  const clean = String(key || '').trim();
  try {
    if (clean) localStorage.setItem(GEMINI_KEY_STORAGE, clean);
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    /* ignore storage restrictions */
  }
  return clean;
}

export function getSavedGeminiModel() {
  try {
    const saved = localStorage.getItem(GEMINI_MODEL_STORAGE);
    if (saved && GEMINI_MODELS.some((m) => m.id === saved)) return saved;
  } catch {
    /* ignore */
  }
  return GEMINI_MODELS[0].id;
}

export function saveGeminiModel(modelId) {
  try {
    localStorage.setItem(GEMINI_MODEL_STORAGE, modelId);
  } catch {
    /* ignore */
  }
  return modelId;
}

// Convert any blob:/data:/https: image URL into a crisp JPEG base64 payload (<= 1400px tall) for Gemini Vision.
function loadCrossOriginImage(src) {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('load failed'));
    el.src = src;
  });
}

async function imageSrcToInlineData(imgSrc) {
  if (imgSrc.startsWith('data:')) {
    const m = imgSrc.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (m) return { mimeType: m[1], data: m[2] };
  }

  let img = null;
  try {
    img = await loadCrossOriginImage(imgSrc);
  } catch {
    const proxied = !imgSrc.startsWith('blob:') ? proxyUrl(imgSrc, 1000) : '';
    if (proxied && proxied !== imgSrc) {
      try {
        img = await loadCrossOriginImage(proxied);
      } catch {
        img = null;
      }
    }
  }
  if (!img) {
    throw new Error(
      'Could not read this image URL (CORS blocked). Upload the card image file directly instead.'
    );
  }

  const maxSide = 1400;
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const base64 = dataUrl.split(',')[1] || '';
  return { mimeType: 'image/jpeg', data: base64 };
}

const OPTCG_PROMPT = `You are an expert One Piece Trading Card Game (OPTCG) card transcriber.
Read every detail from this One Piece TCG card image accurately and return ONLY a JSON object with these exact keys:
{
  "id": "Card ID from bottom-right (e.g. OP14-001, EB05-012, ST36-001, PRB02-001, P-161). Empty string if unreadable.",
  "setCode": "Set prefix only (e.g. OP14, EB05, ST36, PRB02, P). Empty string if unreadable.",
  "name": "Exact English card name. If the card is in Japanese, translate the character/card name into official English OPTCG naming.",
  "category": "One of: Leader, Character, Event, Stage, DON!!",
  "rarity": "Rarity code from the white box in the bottom-right: L, C, UC, R, SR, SEC, SP, TR, P, or DON!!. Empty string if unreadable.",
  "block": "Block number inside the devil-fruit block icon in the bottom-right corner next to the card ID: '1', '2', '3', '4', '5', '6', or 'X'. Empty string for DON!! or if unreadable.",
  "isAlt": false,
  "colors": ["Array of 1 or 2 colors from: Red, Green, Blue, Purple, Black, Yellow (read from the bottom-left color hexagon and borders)"],
  "cost": "For Leader: Life number as string (e.g. '4' or '5'). For Character/Event/Stage: Cost number from top-left circle as string (e.g. '3'). Empty string for DON!! or unreadable.",
  "power": "Power number from top-right as string (e.g. '5000', '6000'). Empty string for Event, Stage, DON!!, or if none.",
  "counter": "Counter number from left side strip as string ('1000' or '2000'). Empty string if no counter.",
  "attributes": ["Array from: Strike, Slash, Ranged, Special, Wisdom (from top-right badge). Empty array for Event/Stage/DON!!."],
  "typesText": "Comma-separated types/traits from bottom bar (e.g. 'Straw Hat Crew, Supernovas'). Translate to official English OPTCG traits if Japanese.",
  "effect": "Main effect text ONLY (do NOT include the Trigger bar here). Wrap official OPTCG flag pills in square brackets exactly like physical English cards: [On Play], [Activate: Main], [When Attacking], [Once Per Turn], [On K.O.], [Your Turn], [Opponent's Turn], [End of Your Turn], [On Your Opponent's Attack], [On Block], [Blocker], [Rush], [Rush: Character], [Double Attack], [Banish], [Unblockable], [Main], [Counter], [DON!! x1], [DON!! x2]. Keep card names in [brackets] and types in {braces}. Translate cleanly into official English OPTCG wording if Japanese. Empty string if vanilla card with no effect.",
  "trigger": "Trigger text from the bottom Trigger bar starting with '[Trigger] ' (e.g. '[Trigger] Play this card.'). Empty string if there is no Trigger bar."
}

Rules:
- Set isAlt to true ONLY if there is a parallel/alt-art star symbol above the bottom-right rarity box or clearly full-art parallel styling.
- Do NOT invent or guess text that isn't on the card. Leave unreadable or absent fields as empty strings or empty arrays.
- Output strictly valid JSON with no markdown fences or extra commentary.`;

function normalizeVisionResult(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};

  const id = String(obj.id || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  const setCode =
    String(obj.setCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '') || (id.includes('-') ? id.split('-')[0] : '');

  const category = VALID_CATEGORIES.has(obj.category) ? obj.category : '';
  const isDon = category === 'DON!!';

  let rarity = String(obj.rarity || '')
    .trim()
    .toUpperCase();
  if (!VALID_RARITIES.has(rarity)) {
    rarity = category === 'Leader' ? 'L' : isDon ? 'DON!!' : '';
  }

  const rawBlock = String(obj.block ?? '')
    .trim()
    .toUpperCase();
  const block = !isDon && (rawBlock === 'X' || /^[1-9]$/.test(rawBlock)) ? rawBlock : '';

  const colors = isDon
    ? []
    : (Array.isArray(obj.colors) ? obj.colors : [])
        .map((c) => String(c || '').trim())
        .filter((c) => VALID_COLORS.has(c))
        .slice(0, 2);

  const attributes =
    category === 'Leader' || category === 'Character'
      ? (Array.isArray(obj.attributes) ? obj.attributes : [])
          .map((a) => String(a || '').trim())
          .filter((a) => VALID_ATTRIBUTES.has(a))
      : [];

  const cleanNum = (v) => {
    const digits = String(v ?? '').replace(/[^0-9]/g, '');
    return digits;
  };

  const cost = isDon ? '' : cleanNum(obj.cost);
  const power = category === 'Leader' || category === 'Character' ? cleanNum(obj.power) : '';
  const rawCounter = category === 'Character' ? cleanNum(obj.counter) : '';
  const counter = rawCounter === '1000' || rawCounter === '2000' ? rawCounter : '';

  const typesText = isDon
    ? ''
    : String(obj.typesText || '')
        .split(/[,/]/)
        .map((t) => t.trim())
        .filter(Boolean)
        .join(', ');

  const effect = String(obj.effect || '').trim();
  let trigger = isDon ? '' : String(obj.trigger || '').trim();
  if (trigger && !/^\[Trigger\]/i.test(trigger)) {
    trigger = `[Trigger] ${trigger}`;
  }

  return {
    id,
    setCode,
    name: String(obj.name || '').trim(),
    category,
    rarity,
    block,
    isAlt: Boolean(obj.isAlt),
    colors,
    cost,
    power,
    counter,
    attributes,
    typesText,
    effect,
    trigger
  };
}

export async function readCardWithGemini(imgSrc, { apiKey, model = getSavedGeminiModel(), onProgress = () => {} } = {}) {
  const key = String(apiKey || getSavedGeminiKey()).trim();
  if (!key) throw new Error('No Google AI Studio API key saved.');

  onProgress(20, 'Preparing card image for Gemini Vision…');
  const inlineData = await imageSrcToInlineData(imgSrc);

  onProgress(55, 'Reading card with Gemini AI…');
  const requestModel = async (targetModel) => {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(key)}`;
    return fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: OPTCG_PROMPT }, { inline_data: { mime_type: inlineData.mimeType, data: inlineData.data } }]
          }
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      })
    });
  };

  let activeModel = model;
  let res = await requestModel(activeModel);

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      detail = errBody?.error?.message || detail;
    } catch {
      /* ignore parse error */
    }

    // If Google deprecated or renamed the selected model and suggested a replacement, retry once automatically.
    const suggestedMatch = detail.match(/use\s+models\/([a-z0-9._-]+)/i);
    const fallbackModel = suggestedMatch?.[1] || (res.status === 404 && activeModel !== 'gemini-3.5-flash-lite' ? 'gemini-3.5-flash-lite' : '');
    if (fallbackModel && fallbackModel !== activeModel) {
      activeModel = fallbackModel;
      onProgress(65, `Switching to ${activeModel}…`);
      res = await requestModel(activeModel);
      if (res.ok) {
        saveGeminiModel(activeModel);
      } else {
        detail = `HTTP ${res.status}`;
        try {
          const retryErr = await res.json();
          detail = retryErr?.error?.message || detail;
        } catch {
          /* ignore */
        }
      }
    }

    if (!res.ok) {
      if (res.status === 401 || res.status === 403 || (res.status === 400 && /api\s*key/i.test(detail))) {
        throw new Error(`Gemini API key rejected: ${detail}`);
      }
      if (res.status === 429) {
        throw new Error(`Gemini free-tier rate limit hit — wait a moment or try again. (${detail})`);
      }
      throw new Error(`Gemini Vision error: ${detail}`);
    }
  }

  onProgress(90, 'Parsing card fields…');
  const payload = await res.json();
  const rawText = payload?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!rawText.trim()) {
    throw new Error('Gemini returned an empty response for this image.');
  }

  // Strip accidental markdown fences if a model ignores responseMimeType
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Could not parse structured card data from Gemini response.');
  }

  onProgress(100, 'Done');
  return normalizeVisionResult(parsed);
}
