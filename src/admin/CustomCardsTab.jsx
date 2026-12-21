import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  ExternalLink,
  ImagePlus,
  KeyRound,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  ScanLine,
  ScanText,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
  Zap
} from 'lucide-react';
import {
  adminDeleteCustomCard,
  adminSaveCustomCard,
  compressCardPhoto,
  nextCustomPrintingId,
  sanitizeCardId,
  tcgplayerImageUrl
} from '../lib/customCards';
import { removeCardWatermark } from '../lib/watermarkRemover';
import { adminIndexCardForScanner } from '../lib/scannerLearning';
import {
  GEMINI_MODELS,
  getSavedGeminiKey,
  getSavedGeminiModel,
  readCardWithGemini,
  saveGeminiKey,
  saveGeminiModel
} from '../lib/cardVision';
import { parseTcgplayerProductId } from '../lib/priceOverrides';
import { CATEGORY_NAMES, COLOR_NAMES } from '../lib/cardFilter';
import { BLOCK_OPTIONS } from '../lib/regulation';
import { formatPrice, getCardPrice, usePrices } from '../hooks/usePrices';
import CardImage from '../components/CardImage';
import LeakedCardsSection from './LeakedCardsSection';
import ScannerAdminSection from './ScannerAdminSection';
import WatermarkRemoverSection from './WatermarkRemoverSection';

const RARITY_OPTIONS = ['P', 'C', 'UC', 'R', 'SR', 'SEC', 'L', 'SP', 'TR', 'DON!!'];
const ATTRIBUTE_OPTIONS = ['Strike', 'Slash', 'Ranged', 'Special', 'Wisdom'];
const ALL_CATEGORIES = [...CATEGORY_NAMES, 'DON!!'];

const fieldCls =
  'w-full rounded-xl bg-ink-900/90 px-3.5 py-2.5 text-sm text-white ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70';

const EMPTY_FORM = {
  id: '',
  baseId: '',
  name: '',
  promoLabel: '',
  isAlt: true,
  category: 'Character',
  rarity: 'P',
  block: '',
  colors: [],
  cost: '',
  power: '',
  counter: '',
  attributes: [],
  typesText: '',
  effect: '',
  trigger: '',
  tcgInput: '',
  imgInput: '',
  market: '',
  low: ''
};

function formFromCustomCard(c) {
  const promo = c.promoLabel || '';
  const types = (c.types || []).filter((t) => !promo || t.toLowerCase() !== promo.toLowerCase());
  const autoImg = c.productId ? tcgplayerImageUrl(c.productId) : '';
  return {
    id: c.id || '',
    baseId: c.baseId || '',
    name: c.name || '',
    promoLabel: promo,
    isAlt: Boolean(c.isAlt),
    category: c.category || 'Character',
    rarity: c.rarity || 'P',
    block: c.block != null ? String(c.block) : '',
    colors: c.colors || [],
    cost: c.cost ?? '',
    power: c.power ?? '',
    counter: c.counter ?? '',
    attributes: c.attributes || [],
    typesText: types.join(', '),
    effect: c.effect || '',
    trigger: c.trigger || '',
    tcgInput: c.productId ? String(c.productId) : '',
    imgInput: c.img && c.img !== autoImg ? c.img : '',
    market: c.market != null ? String(c.market) : '',
    low: c.low != null ? String(c.low) : ''
  };
}

export default function CustomCardsTab({
  cards,
  baseCards = [],
  customCards,
  leakedCards = [],
  leakedGroups = [],
  scanSamples = [],
  scanMistakes = [],
  adminUid
}) {
  const { prices } = usePrices();
  const [section, setSection] = useState('custom'); // 'custom' | 'leaked' | 'scanner' | 'watermark'
  const [pendingLeakImage, setPendingLeakImage] = useState(null);
  const [mode, setMode] = useState('clone'); // 'clone' | 'blank' | 'don'
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [cloneQuery, setCloneQuery] = useState('');
  const [clonedFrom, setClonedFrom] = useState(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [wmBusy, setWmBusy] = useState(false);
  const [wmSkipped, setWmSkipped] = useState(false);
  const [preCleanSnapshot, setPreCleanSnapshot] = useState(null);
  const [originalPhotoUrl, setOriginalPhotoUrl] = useState(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrStatus, setOcrStatus] = useState('');
  const [geminiKey, setGeminiKey] = useState(() => getSavedGeminiKey());
  const [geminiDraft, setGeminiDraft] = useState(() => getSavedGeminiKey());
  const [geminiModel, setGeminiModel] = useState(() => getSavedGeminiModel());
  const [showAiSettings, setShowAiSettings] = useState(false);
  const [saving, setSaving] = useState(false);
  const [indexingId, setIndexingId] = useState(null);
  const [lastSavedCard, setLastSavedCard] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [listQuery, setListQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const photoInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (originalPhotoUrl?.startsWith('blob:') && preCleanSnapshot?.originalPhotoUrl !== originalPhotoUrl) {
        URL.revokeObjectURL(originalPhotoUrl);
      }
    };
  }, [originalPhotoUrl, preCleanSnapshot]);

  const existingIds = useMemo(() => new Set(cards.map((c) => c.id)), [cards]);
  const indexedCardIdSet = useMemo(() => new Set(scanSamples.map((s) => s.cardId)), [scanSamples]);

  const handleIndexForScanner = async (card) => {
    if (!card?.id || indexingId) return;
    setIndexingId(card.id);
    setError('');
    try {
      await adminIndexCardForScanner({ card, kind: 'catalog', note: 'Custom card', adminUid });
      setNotice(`Indexed ${card.name} (${card.id}) — now live in Card Scanner!`);
    } catch (err) {
      setError(err?.message || 'Could not index card for scanner. Make sure firestore.rules are published.');
    } finally {
      setIndexingId(null);
    }
  };

  // Base (non-alt, non-DON) cards for fast "Clone Existing Card" picker
  const baseCatalog = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const c of cards) {
      if (c.category === 'DON!!') continue;
      if (seen.has(c.baseId)) continue;
      seen.add(c.baseId);
      out.push(c);
    }
    return out;
  }, [cards]);

  const cloneMatches = useMemo(() => {
    const q = cloneQuery.trim().toLowerCase();
    if (!q) return [];
    const out = [];
    for (const c of baseCatalog) {
      if (
        c.baseId.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
      ) {
        out.push(c);
        if (out.length >= 8) break;
      }
    }
    return out;
  }, [baseCatalog, cloneQuery]);

  const parsedPid = parseTcgplayerProductId(form.tcgInput);
  const resolvedImg = form.imgInput.trim() || (parsedPid ? tcgplayerImageUrl(parsedPid) : '');
  const highResImg = originalPhotoUrl || resolvedImg;
  const isDon = form.category === 'DON!!';

  const setField = (patch) => {
    if ('imgInput' in patch) setOriginalPhotoUrl(null);
    setForm((prev) => ({ ...prev, ...patch }));
    setError('');
    setNotice('');
  };

  const toggleInList = (key, val) => {
    setForm((prev) => {
      const cur = prev[key] || [];
      return { ...prev, [key]: cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val] };
    });
  };

  const resetForm = (nextMode = mode) => {
    setEditingId(null);
    setClonedFrom(null);
    setCloneQuery('');
    setOriginalPhotoUrl(null);
    setError('');
    setNotice('');
    if (nextMode === 'don') {
      setMode('don');
      setStatsOpen(false);
      setForm({
        ...EMPTY_FORM,
        id: nextCustomPrintingId('DON', existingIds, true),
        baseId: 'DON!!',
        name: 'DON!! Card ()',
        isAlt: false,
        category: 'DON!!',
        rarity: 'DON!!',
        effect: 'Your Turn +1000'
      });
    } else if (nextMode === 'blank') {
      setMode('blank');
      setStatsOpen(true);
      setForm({ ...EMPTY_FORM, isAlt: false });
    } else {
      setMode('clone');
      setStatsOpen(false);
      setForm(EMPTY_FORM);
    }
  };

  const applyClone = (baseCard) => {
    const suggestedId = nextCustomPrintingId(baseCard.baseId, existingIds, false);
    setEditingId(null);
    setMode('clone');
    setClonedFrom(baseCard);
    setCloneQuery('');
    setOriginalPhotoUrl(null);
    setStatsOpen(false);
    setError('');
    setNotice('');
    setForm({
      ...EMPTY_FORM,
      id: suggestedId,
      baseId: baseCard.baseId,
      name: baseCard.name,
      promoLabel: '',
      isAlt: true,
      category: baseCard.category || 'Character',
      rarity: baseCard.rarity || 'P',
      block: baseCard.block != null ? String(baseCard.block) : '',
      colors: [...(baseCard.colors || [])],
      cost: baseCard.cost ?? '',
      power: baseCard.power ?? '',
      counter: baseCard.counter ?? '',
      attributes: [...(baseCard.attributes || [])],
      typesText: (baseCard.types || []).join(', '),
      effect: baseCard.effect || '',
      trigger: baseCard.trigger || ''
    });
  };

  const startEdit = (card) => {
    setEditingId(card.id);
    setClonedFrom(null);
    setOriginalPhotoUrl(null);
    setMode(card.category === 'DON!!' ? 'don' : 'blank');
    setStatsOpen(card.category !== 'DON!!');
    setForm(formFromCustomCard(card));
    setError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onTcgChange = (val) => {
    const pid = parseTcgplayerProductId(val);
    setForm((prev) => {
      const next = { ...prev, tcgInput: val };
      if (prev.category === 'DON!!' && pid && !editingId && (!prev.id || /^DON-(C\d+|\d+)$/.test(prev.id))) {
        next.id = nextCustomPrintingId('DON', existingIds, true, pid);
      }
      return next;
    });
    setError('');
    setNotice('');
  };

  const onUploadPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setError('');
    setNotice('');
    setWmSkipped(false);
    setPreCleanSnapshot(null);
    try {
      const dataUrl = await compressCardPhoto(file);
      const hiRes = URL.createObjectURL(file);
      setOriginalPhotoUrl(hiRes);
      setForm((prev) => ({ ...prev, imgInput: dataUrl }));
    } catch (err) {
      setError(err?.message || 'Could not process that image.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemoveWatermark = async (force = false) => {
    if (!highResImg || wmBusy) return;
    setWmBusy(true);
    setError('');
    setNotice('');
    try {
      const srcForClean = preCleanSnapshot?.originalPhotoUrl || highResImg;
      const res = await removeCardWatermark(srcForClean, { force });
      if (!res.cleaned) {
        setWmSkipped(true);
        setNotice(res.reason || 'No standard semi-transparent Bandai SAMPLE watermark detected.');
        return;
      }
      if (!preCleanSnapshot) {
        setPreCleanSnapshot({
          originalPhotoUrl: highResImg,
          imgInput: form.imgInput
        });
      }
      setOriginalPhotoUrl(res.hiResDataUrl);
      setForm((prev) => ({ ...prev, imgInput: res.compressedDataUrl }));
      setWmSkipped(false);
      setNotice(
        res.forced
          ? 'Forced SAMPLE watermark removal applied — inspect the preview or click Undo to revert.'
          : 'Removed SAMPLE watermark! Preview & saved art updated (click Undo to revert).'
      );
    } catch (err) {
      setError(err?.message || 'Could not remove watermark from this image.');
    } finally {
      setWmBusy(false);
    }
  };

  const handleUndoWatermark = () => {
    if (!preCleanSnapshot) return;
    setOriginalPhotoUrl(preCleanSnapshot.originalPhotoUrl);
    setForm((prev) => ({ ...prev, imgInput: preCleanSnapshot.imgInput }));
    setPreCleanSnapshot(null);
    setWmSkipped(false);
    setNotice('Restored original image before watermark removal.');
  };

  const handleSendToLeaked = (payload) => {
    setPendingLeakImage({ ...payload, nonce: Date.now() });
    setSection('leaked');
  };

  const handleSendToCustom = (payload) => {
    setEditingId(null);
    setOriginalPhotoUrl(payload.hiResDataUrl || payload.compressedDataUrl);
    setPreCleanSnapshot(null);
    setWmSkipped(false);
    setForm((prev) => ({ ...prev, imgInput: payload.compressedDataUrl }));
    setError('');
    setNotice(
      `Loaded cleaned artwork${payload.filename ? ` (${payload.filename})` : ''} from Watermark Remover — click Auto-read or fill in card details.`
    );
    setSection('custom');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveAiKey = () => {
    const saved = saveGeminiKey(geminiDraft);
    saveGeminiModel(geminiModel);
    setGeminiKey(saved);
    setGeminiDraft(saved);
    setShowAiSettings(false);
    setNotice(
      saved
        ? 'Google AI Studio key saved on this browser — Auto-read will now use Gemini Vision.'
        : 'API key cleared — Auto-read will use local Tesseract OCR.'
    );
  };

  const handleAutoRead = async () => {
    if (!highResImg || ocrBusy) return;
    const activeKey = getSavedGeminiKey() || geminiKey;
    const activeModel = getSavedGeminiModel() || geminiModel;
    const useGemini = Boolean(activeKey);
    setGeminiKey(activeKey);
    setGeminiModel(activeModel);
    setOcrBusy(true);
    setOcrStatus(useGemini ? 'Contacting Gemini AI…' : 'Starting OCR…');
    setError('');
    setNotice('');
    try {
      let result;
      if (useGemini) {
        result = await readCardWithGemini(highResImg, {
          apiKey: activeKey,
          model: activeModel,
          onProgress: (pct, step) => {
            setOcrStatus(pct > 0 && pct < 100 ? `${step} (${pct}%)` : step);
          }
        });
      } else {
        const { readCardFromImage } = await import('../lib/cardOcr');
        result = await readCardFromImage(highResImg, (pct, step) => {
          setOcrStatus(pct > 0 && pct < 100 ? `${step} (${pct}%)` : step);
        });
      }

      const patch = {};
      const filled = [];
      const detectedIsDon = result.category === 'DON!!';

      if (result.id) {
        const base = result.id.split('_')[0];
        if (!detectedIsDon) {
          patch.baseId = base;
        }
        if (!editingId) {
          patch.id = existingIds.has(result.id)
            ? nextCustomPrintingId(base, existingIds, detectedIsDon, parsedPid)
            : result.id;
        }
        filled.push('ID');
      }
      if (result.name) {
        patch.name = result.name;
        filled.push('Name');
      }
      if (result.category) {
        patch.category = result.category;
        filled.push('Category');
      }
      if (result.rarity) {
        patch.rarity = result.rarity;
        filled.push('Rarity');
      }
      if (result.block) {
        patch.block = result.block;
        filled.push('Block');
      }
      if (useGemini && typeof result.isAlt === 'boolean' && !detectedIsDon) {
        patch.isAlt = result.isAlt;
      }
      if (result.colors?.length) {
        patch.colors = result.colors;
        filled.push('Colors');
      }
      if (result.cost !== '') {
        patch.cost = result.cost;
        filled.push(result.category === 'Leader' ? 'Life' : 'Cost');
      }
      if (result.power !== '') {
        patch.power = result.power;
        filled.push('Power');
      }
      if (result.counter !== '') {
        patch.counter = result.counter;
        filled.push('Counter');
      }
      if (result.attributes?.length) {
        patch.attributes = result.attributes;
        filled.push('Attribute');
      }
      if (result.typesText) {
        patch.typesText = result.typesText;
        filled.push('Types');
      }
      if (result.effect) {
        patch.effect = result.effect;
        filled.push('Effect');
      }
      if (result.trigger) {
        patch.trigger = result.trigger;
        filled.push('Trigger');
      }

      if (filled.length) {
        setForm((prev) => ({ ...prev, ...patch }));
        if (!detectedIsDon) setStatsOpen(true);
        const engineLabel = useGemini ? 'Gemini AI' : 'Local OCR';
        setNotice(`${engineLabel} filled ${filled.length} fields (${filled.join(', ')}) — double-check and save.`);
      } else {
        setError('Could not read clear text from that image. Try uploading a sharper card photo or adding a free Google AI Studio key.');
      }
    } catch (err) {
      setError(err?.message || 'Auto-read failed on this image.');
    } finally {
      setOcrBusy(false);
      setOcrStatus('');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const cleanId = sanitizeCardId(form.id);
    if (!cleanId) {
      setError('Enter a Card ID (e.g. ST21-003_c1 or P-160).');
      return;
    }
    if (!editingId && existingIds.has(cleanId)) {
      setError(`Card ID "${cleanId}" already exists. Use a unique suffix like ${nextCustomPrintingId(form.baseId || cleanId, existingIds, isDon)}.`);
      return;
    }
    if (!form.name.trim()) {
      setError('Enter a card name.');
      return;
    }
    if (!resolvedImg) {
      setError('Paste a TCGplayer URL/ID, an image URL, or upload a card photo so the card has artwork.');
      return;
    }

    setSaving(true);
    try {
      const types = form.typesText
        .split(/[,/]/)
        .map((s) => s.trim())
        .filter(Boolean);

      const saved = await adminSaveCustomCard({
        card: {
          id: cleanId,
          baseId: isDon ? 'DON!!' : sanitizeCardId(form.baseId || cleanId.split('_')[0]),
          isAlt: isDon ? false : form.isAlt,
          name: form.name.trim(),
          promoLabel: form.promoLabel.trim(),
          category: form.category,
          rarity: isDon ? 'DON!!' : form.rarity,
          block: isDon ? null : form.block,
          colors: isDon ? [] : form.colors,
          cost: isDon ? null : form.cost,
          power: isDon ? null : form.power,
          counter: isDon ? null : form.counter,
          attributes: isDon ? [] : form.attributes,
          types,
          effect: form.effect,
          trigger: isDon ? '' : form.trigger,
          img: resolvedImg,
          productId: parsedPid,
          market: form.market,
          low: form.low
        },
        adminUid,
        isEdit: Boolean(editingId)
      });

      setLastSavedCard(saved);
      setNotice(
        `${editingId ? 'Updated' : 'Added'} ${saved.name} (${saved.id}) — now live in Cards, Inventory, and Decks!`
      );
      setEditingId(null);
      setClonedFrom(null);
      setOriginalPhotoUrl(null);
      setForm(EMPTY_FORM);
      setMode('clone');
      setStatsOpen(false);
    } catch (err) {
      const msg = err?.message || 'Failed to save custom card.';
      if (/permission|insufficient/i.test(msg)) {
        setError('Firestore blocked the write — publish the updated firestore.rules (adding config/customCards) in Firebase Console first.');
      } else {
        setError(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (card) => {
    setError('');
    setNotice('');
    try {
      await adminDeleteCustomCard({ cardId: card.id, cardName: card.name, adminUid });
      if (editingId === card.id) resetForm('clone');
      setConfirmDeleteId(null);
      setNotice(`Removed ${card.name} (${card.id}) from the database.`);
    } catch (err) {
      setError(err?.message || 'Could not remove that card.');
    }
  };

  const filteredCustom = useMemo(() => {
    const q = listQuery.trim().toLowerCase();
    if (!q) return customCards;
    return customCards.filter(
      (c) =>
        c.id.toLowerCase().includes(q) ||
        c.baseId.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.promoLabel || '').toLowerCase().includes(q)
    );
  }, [customCards, listQuery]);

  const previewCard = {
    uid: 'preview',
    id: sanitizeCardId(form.id) || 'NEW-001',
    baseId: isDon ? 'DON!!' : sanitizeCardId(form.baseId || form.id.split('_')[0]) || 'NEW-001',
    name: form.name.trim() || 'Card Name',
    category: form.category,
    rarity: isDon ? 'DON!!' : form.rarity,
    block: isDon ? null : form.block || null,
    colors: isDon ? [] : form.colors,
    cost: form.cost !== '' ? Number(form.cost) : null,
    power: form.power !== '' ? Number(form.power) : null,
    counter: form.counter !== '' ? Number(form.counter) : null,
    img: resolvedImg
  };

  return (
    <div className="space-y-6">
      {/* Sub-section Switcher: Promos & Missing Cards vs Leaked Cards vs Scanner & Misscans */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink-850/90 p-2 ring-1 ring-white/[0.08]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSection('custom')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
              section === 'custom'
                ? 'bg-blood-500 text-white shadow-sm'
                : 'text-zinc-400 hover:bg-ink-800 hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Promos &amp; Missing Cards
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                section === 'custom' ? 'bg-black/25 text-white' : 'bg-ink-900 text-zinc-400'
              }`}
            >
              {customCards.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSection('leaked')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
              section === 'leaked'
                ? 'bg-fuchsia-500 text-white shadow-sm'
                : 'text-zinc-400 hover:bg-ink-800 hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Leaked Cards
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                section === 'leaked' ? 'bg-black/25 text-white' : 'bg-fuchsia-500/15 text-fuchsia-300'
              }`}
            >
              {leakedCards.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSection('scanner')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
              section === 'scanner'
                ? 'bg-sky-500 text-ink-950 shadow-sm'
                : 'text-zinc-400 hover:bg-ink-800 hover:text-white'
            }`}
          >
            <ScanLine className="h-3.5 w-3.5" />
            Scanner &amp; Misscans
            {scanMistakes.length > 0 ? (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                  section === 'scanner' ? 'bg-black/20 text-ink-950' : 'bg-amber-400 text-ink-950'
                }`}
              >
                {scanMistakes.length}
              </span>
            ) : scanSamples.length > 0 ? (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                  section === 'scanner' ? 'bg-black/20 text-ink-950' : 'bg-sky-500/15 text-sky-300'
                }`}
              >
                {scanSamples.length}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setSection('watermark')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
              section === 'watermark'
                ? 'bg-emerald-500 text-ink-950 shadow-sm'
                : 'text-zinc-400 hover:bg-ink-800 hover:text-white'
            }`}
          >
            <Eraser className="h-3.5 w-3.5" />
            Watermark Remover
          </button>
        </div>
        <p className="px-2 text-[11px] text-zinc-400">
          {section === 'leaked'
            ? `${leakedGroups.length} leak ${leakedGroups.length === 1 ? 'group' : 'groups'} · auto-replaced when official cards sync`
            : section === 'scanner'
              ? `${scanSamples.length} live samples · ${scanMistakes.length} player misscan ${scanMistakes.length === 1 ? 'ping' : 'pings'}`
              : section === 'watermark'
                ? 'Strip Bandai SAMPLE watermarks locally before adding leaks or promos'
                : 'Permanent custom promos, Dash Packs & DON!!'}
        </p>
      </div>

      {section === 'leaked' ? (
        <LeakedCardsSection
          cards={cards}
          baseCards={baseCards}
          customCards={customCards}
          leakedCards={leakedCards}
          leakedGroups={leakedGroups}
          scanSamples={scanSamples}
          incomingImage={pendingLeakImage}
          onConsumeIncomingImage={() => setPendingLeakImage(null)}
          adminUid={adminUid}
        />
      ) : section === 'scanner' ? (
        <ScannerAdminSection
          cards={cards}
          customCards={customCards}
          leakedCards={leakedCards}
          scanSamples={scanSamples}
          scanMistakes={scanMistakes}
          adminUid={adminUid}
        />
      ) : section === 'watermark' ? (
        <WatermarkRemoverSection
          onSendToLeaked={handleSendToLeaked}
          onSendToCustom={handleSendToCustom}
        />
      ) : (
        <>
      {/* Main 2-column Desktop Form + Live Preview */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-3xl bg-ink-850/90 p-5 sm:p-6 ring-1 ring-white/[0.08]"
        >
          {/* Header + Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
            <div>
              <h2 className="text-base font-black text-white">
                {editingId ? `Editing ${editingId}` : 'Add Missing or Promo Card'}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Add Pirate&apos;s Party, Dash Pack, Welcome Pack, or brand-new cards live without waiting for a database sync.
              </p>
            </div>
            {editingId ? (
              <button
                type="button"
                onClick={() => resetForm('clone')}
                className="flex items-center gap-1.5 rounded-xl bg-ink-800 px-3 py-1.5 text-xs font-bold text-zinc-300 ring-1 ring-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                Cancel edit
              </button>
            ) : (
              <div className="flex rounded-xl bg-ink-900 p-1 ring-1 ring-white/10">
                {[
                  { id: 'clone', label: 'Clone Card', icon: Copy },
                  { id: 'blank', label: 'Blank Card', icon: Plus },
                  { id: 'don', label: 'New DON!!', icon: Zap }
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => resetForm(id)}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                      mode === id
                        ? 'bg-blood-500 text-white shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-2xl bg-blood-500/15 px-4 py-3 text-xs font-semibold text-blood-200 ring-1 ring-blood-500/35">
              {error}
            </div>
          )}
          {notice && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-emerald-500/15 px-4 py-3 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-500/35">
              <span className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </span>
              {lastSavedCard && (
                <button
                  type="button"
                  disabled={indexingId === lastSavedCard.id}
                  onClick={() => handleIndexForScanner(lastSavedCard)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-500/20 px-3 py-1.5 text-[11px] font-black text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/30 disabled:opacity-50"
                >
                  {indexingId === lastSavedCard.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ScanLine className="h-3.5 w-3.5" />
                  )}
                  {indexedCardIdSet.has(lastSavedCard.id) ? 'Re-index Scanner' : 'Index for Scanner'}
                </button>
              )}
            </div>
          )}

          {/* Step 1: Clone Picker (when in Clone mode and not editing) */}
          {mode === 'clone' && !editingId && (
            <div className="space-y-2.5 rounded-2xl bg-ink-900/70 p-4 ring-1 ring-white/[0.07]">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-black uppercase tracking-wider text-zinc-400">
                  1. Pick Base Card to Clone Stats From
                </label>
                {clonedFrom && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-500/30">
                    <Check className="h-3 w-3" />
                    Cloned {clonedFrom.baseId} · {clonedFrom.name}
                  </span>
                )}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="search"
                  value={cloneQuery}
                  onChange={(e) => setCloneQuery(e.target.value)}
                  placeholder="Search e.g. ST21-003, Sanji, O-Nami, OP05-062…"
                  className="w-full rounded-xl bg-ink-850 py-2.5 pl-10 pr-3 text-sm text-white ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
                />
              </div>
              {cloneMatches.length > 0 && (
                <div className="grid max-h-60 gap-1.5 overflow-y-auto pt-1 sm:grid-cols-2">
                  {cloneMatches.map((c) => (
                    <button
                      key={c.uid}
                      type="button"
                      onClick={() => applyClone(c)}
                      className="flex items-center gap-2.5 rounded-xl bg-ink-850/90 p-2 text-left ring-1 ring-white/[0.07] transition hover:bg-ink-800 hover:ring-blood-500/40"
                    >
                      <CardImage card={c} className="h-12 w-9 shrink-0 rounded-md" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-black text-white">{c.name}</p>
                        <p className="text-[11px] font-semibold text-zinc-400">
                          {c.baseId} · {c.rarity} · {c.category}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Step 2: Artwork & TCGplayer Link */}
          <div className="space-y-3 rounded-2xl bg-ink-900/50 p-4 ring-1 ring-white/[0.06]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-black uppercase tracking-wider text-zinc-400">
                {mode === 'clone' && !editingId ? '2. Artwork & TCGplayer Link' : 'Artwork & TCGplayer Link'}
              </p>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                onChange={onUploadPhoto}
                className="hidden"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {highResImg && (
                  <button
                    type="button"
                    disabled={ocrBusy || photoBusy}
                    onClick={handleAutoRead}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-black text-white shadow-sm ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60 ${
                      geminiKey
                        ? 'bg-gradient-to-r from-emerald-500 to-sky-500'
                        : 'bg-gradient-to-r from-sky-500 to-fuchsia-500'
                    }`}
                  >
                    {ocrBusy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>{ocrStatus || 'Reading…'}</span>
                      </>
                    ) : (
                      <>
                        {geminiKey ? <Sparkles className="h-3.5 w-3.5" /> : <ScanText className="h-3.5 w-3.5" />}
                        <span>{geminiKey ? 'Auto-read (Gemini AI)' : 'Auto-read (Local OCR)'}</span>
                      </>
                    )}
                  </button>
                )}
                {highResImg && (
                  <button
                    type="button"
                    disabled={wmBusy || photoBusy || ocrBusy}
                    onClick={() => handleRemoveWatermark(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-black text-emerald-300 ring-1 ring-emerald-500/35 transition hover:bg-emerald-500/25 active:scale-[0.98] disabled:opacity-50"
                  >
                    {wmBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eraser className="h-3.5 w-3.5" />}
                    <span>{wmBusy ? 'Cleaning…' : 'Remove SAMPLE'}</span>
                  </button>
                )}
                {wmSkipped && highResImg && (
                  <button
                    type="button"
                    disabled={wmBusy}
                    onClick={() => handleRemoveWatermark(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-black text-amber-300 ring-1 ring-amber-400/35 transition hover:bg-amber-500/25 disabled:opacity-50"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Force remove</span>
                  </button>
                )}
                {preCleanSnapshot && (
                  <button
                    type="button"
                    onClick={handleUndoWatermark}
                    title="Restore original image"
                    className="inline-flex items-center gap-1 rounded-lg bg-ink-800 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Undo</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setGeminiDraft(getSavedGeminiKey() || geminiKey);
                    setGeminiModel(getSavedGeminiModel() || geminiModel);
                    setShowAiSettings((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-black ring-1 transition ${
                    geminiKey
                      ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/35 hover:bg-emerald-500/25'
                      : 'bg-ink-800 text-zinc-300 ring-white/10 hover:text-white'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {geminiKey ? 'Gemini AI Active' : 'Google AI Key'}
                </button>
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={photoBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ink-800 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-700 hover:text-white disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5 text-sky-400" />
                  {photoBusy ? 'Compressing…' : 'Upload card photo'}
                </button>
              </div>
            </div>

            {showAiSettings && (
              <div className="space-y-3 rounded-2xl bg-ink-900/95 p-3.5 ring-1 ring-sky-400/30">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-black text-white">
                      <Sparkles className="h-3.5 w-3.5 text-sky-400" />
                      Google AI Studio (Gemini Vision) Reader
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                      Shared with Leaked Cards and stored <strong className="text-zinc-200">only in this browser</strong>. Reads ID, Name, Rarity, Block #, stats, traits &amp; effect text straight from uploaded art or TCGplayer links.
                    </p>
                  </div>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-black text-sky-300 ring-1 ring-sky-400/35 hover:bg-sky-500/25"
                  >
                    Get free API key <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-[1fr_220px]">
                  <label className="space-y-1">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                      Google AI Studio API Key
                    </span>
                    <input
                      type="password"
                      autoComplete="off"
                      value={geminiDraft}
                      onChange={(e) => setGeminiDraft(e.target.value)}
                      placeholder="AIza…"
                      className={`${fieldCls} font-mono`}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                      Gemini Model
                    </span>
                    <select
                      value={geminiModel}
                      onChange={(e) => setGeminiModel(e.target.value)}
                      className={fieldCls}
                    >
                      {GEMINI_MODELS.map((m) => (
                        <option key={m.id} value={m.id} className="bg-ink-900">
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {geminiKey ? (
                    <button
                      type="button"
                      onClick={() => {
                        saveGeminiKey('');
                        setGeminiKey('');
                        setGeminiDraft('');
                        setShowAiSettings(false);
                        setNotice('Google AI key removed — Auto-read will fall back to local Tesseract OCR.');
                      }}
                      className="rounded-xl bg-blood-500/15 px-3 py-1.5 text-xs font-bold text-blood-300 ring-1 ring-blood-500/30 hover:bg-blood-500/25"
                    >
                      Clear saved key
                    </button>
                  ) : (
                    <span className="text-[11px] text-zinc-500">Currently using local Tesseract OCR fallback</span>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAiSettings(false)}
                      className="rounded-xl bg-ink-800 px-3 py-1.5 text-xs font-bold text-zinc-300 ring-1 ring-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveAiKey}
                      className="rounded-xl bg-sky-500 px-4 py-1.5 text-xs font-black text-ink-950 hover:bg-sky-400"
                    >
                      Save key locally
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[11px] font-bold text-zinc-400">
                  TCGplayer URL or Product ID <span className="text-zinc-500">(auto-fills art &amp; live pricing)</span>
                </span>
                <input
                  value={form.tcgInput}
                  onChange={(e) => onTcgChange(e.target.value)}
                  placeholder="https://www.tcgplayer.com/product/693117/… or 693117"
                  className={fieldCls}
                />
                {parsedPid && (
                  <p className="text-[11px] font-semibold text-emerald-400">
                    ✓ Linked to TCGplayer #{parsedPid}
                  </p>
                )}
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-bold text-zinc-400">
                  Custom Image URL <span className="text-zinc-500">(optional override)</span>
                </span>
                <div className="flex gap-1.5">
                  <input
                    value={form.imgInput.startsWith('data:') ? '[Uploaded photo]' : form.imgInput}
                    readOnly={form.imgInput.startsWith('data:')}
                    onChange={(e) => setField({ imgInput: e.target.value })}
                    placeholder="https://… (leave blank to use TCGplayer art)"
                    className={fieldCls}
                  />
                  {form.imgInput && (
                    <button
                      type="button"
                      onClick={() => setField({ imgInput: '' })}
                      aria-label="Clear custom image"
                      className="shrink-0 rounded-xl bg-ink-800 px-2.5 text-zinc-400 ring-1 ring-white/10 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-0.5">
              <label className="space-y-1">
                <span className="text-[11px] font-bold text-zinc-400">Temp Market $ (optional)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.market}
                  onChange={(e) => setField({ market: e.target.value })}
                  placeholder="e.g. 12.50"
                  className={fieldCls}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-bold text-zinc-400">Temp Low $ (optional)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.low}
                  onChange={(e) => setField({ low: e.target.value })}
                  placeholder="e.g. 10.00"
                  className={fieldCls}
                />
              </label>
            </div>
          </div>

          {/* Step 3: Card Identity & Promo Tag */}
          <div className="space-y-3">
            <p className="text-xs font-black uppercase tracking-wider text-zinc-400">
              Card Identity
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[11px] font-bold text-zinc-400">Card Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setField({ name: e.target.value })}
                  placeholder={isDon ? 'DON!! Card (Uta) (Gold)' : 'Sanji'}
                  className={fieldCls}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-bold text-zinc-400">
                  Promo / Set Tag <span className="text-zinc-500">(searchable!)</span>
                </span>
                <input
                  value={form.promoLabel}
                  onChange={(e) => setField({ promoLabel: e.target.value })}
                  placeholder="e.g. Pirates Party, Dash Pack 2025"
                  className={fieldCls}
                />
              </label>
            </div>

            <div className={`grid gap-3 ${isDon ? 'sm:grid-cols-2' : 'sm:grid-cols-4'}`}>
              <label className="space-y-1">
                <span className="text-[11px] font-bold text-zinc-400">Unique Printing ID *</span>
                <input
                  required
                  disabled={Boolean(editingId)}
                  value={form.id}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      id: nextId,
                      baseId:
                        !isDon && (!prev.baseId || prev.baseId === prev.id.split('_')[0])
                          ? nextId.split('_')[0]
                          : prev.baseId
                    }));
                  }}
                  placeholder={isDon ? 'DON-725001' : 'ST21-003_c1'}
                  className={`${fieldCls} font-mono disabled:opacity-60`}
                />
              </label>

              {!isDon && (
                <label className="space-y-1">
                  <span className="text-[11px] font-bold text-zinc-400">Display Card # *</span>
                  <input
                    value={form.baseId}
                    onChange={(e) => setField({ baseId: e.target.value })}
                    placeholder="ST21-003"
                    className={`${fieldCls} font-mono`}
                  />
                </label>
              )}

              <label className="space-y-1">
                <span className="text-[11px] font-bold text-zinc-400">Rarity</span>
                <select
                  value={isDon ? 'DON!!' : form.rarity}
                  disabled={isDon}
                  onChange={(e) => setField({ rarity: e.target.value })}
                  className={fieldCls}
                >
                  {RARITY_OPTIONS.map((r) => (
                    <option key={r} value={r} className="bg-ink-900">
                      {r}
                    </option>
                  ))}
                </select>
              </label>

              {!isDon && (
                <label className="space-y-1">
                  <span className="text-[11px] font-bold text-zinc-400">Block #</span>
                  <select
                    value={form.block}
                    onChange={(e) => setField({ block: e.target.value })}
                    className={fieldCls}
                  >
                    <option value="" className="bg-ink-900">
                      Auto / None
                    </option>
                    {BLOCK_OPTIONS.map((b) => (
                      <option key={b} value={b} className="bg-ink-900">
                        Block {b}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {!isDon && (
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-ink-900/60 px-3.5 py-2.5 ring-1 ring-white/[0.06]">
                <input
                  type="checkbox"
                  checked={form.isAlt}
                  onChange={(e) => setField({ isAlt: e.target.checked })}
                  className="h-4 w-4 rounded accent-blood-500"
                />
                <span className="text-xs font-semibold text-zinc-200">
                  Counts as Alt Art / Promo printing{' '}
                  <span className="font-normal text-zinc-400">
                    (leave checked for alternate printings of existing cards like Pirate&apos;s Party Sanji; uncheck for brand-new unique promo cards)
                  </span>
                </span>
              </label>
            )}
          </div>

          {/* Step 4: Collapsible Card Stats (auto-collapsed when cloned) */}
          {!isDon && (
            <div className="rounded-2xl bg-ink-900/40 ring-1 ring-white/[0.06]">
              <button
                type="button"
                onClick={() => setStatsOpen((o) => !o)}
                className="flex w-full items-center justify-between px-4 py-3 text-left"
              >
                <span className="text-xs font-black uppercase tracking-wider text-zinc-400">
                  Card Stats &amp; Effect Text
                  {clonedFrom && !statsOpen && (
                    <span className="ml-2 font-semibold normal-case tracking-normal text-emerald-400">
                      (Auto-filled from {clonedFrom.baseId})
                    </span>
                  )}
                </span>
                {statsOpen ? (
                  <ChevronUp className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                )}
              </button>

              {statsOpen && (
                <div className="space-y-3 border-t border-white/[0.06] px-4 pb-4 pt-3">
                  <div className="grid gap-3 sm:grid-cols-4">
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold text-zinc-400">Card Type</span>
                      <select
                        value={form.category}
                        onChange={(e) => setField({ category: e.target.value })}
                        className={fieldCls}
                      >
                        {ALL_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat} className="bg-ink-900">
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold text-zinc-400">Cost / Life</span>
                      <input
                        type="number"
                        value={form.cost}
                        onChange={(e) => setField({ cost: e.target.value })}
                        placeholder="3"
                        className={fieldCls}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold text-zinc-400">Power</span>
                      <input
                        type="number"
                        step="1000"
                        value={form.power}
                        onChange={(e) => setField({ power: e.target.value })}
                        placeholder="5000"
                        className={fieldCls}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold text-zinc-400">Counter</span>
                      <input
                        type="number"
                        step="1000"
                        value={form.counter}
                        onChange={(e) => setField({ counter: e.target.value })}
                        placeholder="1000"
                        className={fieldCls}
                      />
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-zinc-400">Colors</span>
                    <div className="flex flex-wrap gap-1.5">
                      {COLOR_NAMES.map((c) => {
                        const on = form.colors.includes(c);
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => toggleInList('colors', c)}
                            className={`rounded-full px-3 py-1 text-xs font-bold ring-1 transition ${
                              on
                                ? 'bg-white text-ink-950 ring-white'
                                : 'bg-ink-900 text-zinc-400 ring-white/10 hover:text-white'
                            }`}
                          >
                            {c}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-zinc-400">Attributes</span>
                    <div className="flex flex-wrap gap-1.5">
                      {ATTRIBUTE_OPTIONS.map((a) => {
                        const on = form.attributes.includes(a);
                        return (
                          <button
                            key={a}
                            type="button"
                            onClick={() => toggleInList('attributes', a)}
                            className={`rounded-full px-3 py-1 text-xs font-bold ring-1 transition ${
                              on
                                ? 'bg-sky-400 text-ink-950 ring-sky-300'
                                : 'bg-ink-900 text-zinc-400 ring-white/10 hover:text-white'
                            }`}
                          >
                            {a}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-zinc-400">Traits / Types (comma-separated)</span>
                    <input
                      value={form.typesText}
                      onChange={(e) => setField({ typesText: e.target.value })}
                      placeholder="Straw Hat Crew"
                      className={fieldCls}
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-zinc-400">Effect Text</span>
                    <textarea
                      rows={3}
                      value={form.effect}
                      onChange={(e) => setField({ effect: e.target.value })}
                      placeholder="[On Play] …"
                      className={fieldCls}
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-zinc-400">Trigger (optional)</span>
                    <input
                      value={form.trigger}
                      onChange={(e) => setField({ trigger: e.target.value })}
                      placeholder="[Trigger] …"
                      className={fieldCls}
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Action Row */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => resetForm(mode)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink-800 px-4 py-2.5 text-xs font-bold text-zinc-300 ring-1 ring-white/10 hover:bg-ink-700 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-b from-blood-500 to-blood-600 px-5 py-2.5 text-xs font-black text-white shadow-lg shadow-blood-600/30 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Add to Database'}
            </button>
          </div>
        </form>

        {/* Live Card Preview Panel */}
        <aside className="space-y-4 rounded-3xl bg-ink-850/90 p-5 ring-1 ring-white/[0.08] lg:sticky lg:top-20">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-black uppercase tracking-[0.14em] text-zinc-500">Live Preview</p>
            <span className="rounded-full bg-ink-800 px-2.5 py-0.5 font-mono text-[10px] font-bold text-zinc-300 ring-1 ring-white/10">
              {previewCard.id}
            </span>
          </div>

          <div className="mx-auto w-48">
            {resolvedImg ? (
              <CardImage
                key={resolvedImg}
                card={previewCard}
                priority
                className="aspect-[63/88] w-full rounded-2xl shadow-2xl shadow-black/70 ring-1 ring-white/15"
              />
            ) : (
              <div className="flex aspect-[63/88] w-full flex-col items-center justify-center gap-2 rounded-2xl bg-ink-900/90 p-4 text-center ring-1 ring-dashed ring-white/15">
                <ImagePlus className="h-8 w-8 text-zinc-600" />
                <p className="text-xs font-semibold text-zinc-500">
                  Paste a TCGplayer URL, image URL, or upload a card photo
                </p>
              </div>
            )}
          </div>

          {highResImg && (
            <button
              type="button"
              disabled={ocrBusy || photoBusy}
              onClick={handleAutoRead}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black text-white shadow-md ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60 ${
                geminiKey
                  ? 'bg-gradient-to-r from-emerald-500 to-sky-500 shadow-emerald-600/20'
                  : 'bg-gradient-to-r from-sky-500 to-fuchsia-500 shadow-sky-600/20'
              }`}
            >
              {ocrBusy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span className="truncate">{ocrStatus || 'Reading card…'}</span>
                </>
              ) : (
                <>
                  {geminiKey ? <Sparkles className="h-3.5 w-3.5" /> : <ScanText className="h-3.5 w-3.5" />}
                  {geminiKey ? 'Auto-read (Gemini AI)' : 'Auto-read (Local OCR)'}
                </>
              )}
            </button>
          )}

          <div className="space-y-1.5 text-center">
            <p className="text-sm font-black text-white">{previewCard.name}</p>
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-bold text-zinc-400">
              <span className="font-mono text-zinc-200">{previewCard.baseId}</span>
              <span>·</span>
              <span>{previewCard.rarity}</span>
              {previewCard.block && (
                <>
                  <span>·</span>
                  <span>Block {previewCard.block}</span>
                </>
              )}
              {form.promoLabel.trim() && (
                <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-black text-amber-300 ring-1 ring-amber-400/30">
                  {form.promoLabel.trim()}
                </span>
              )}
              {form.isAlt && !isDon && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-blood-500/15 px-2 py-0.5 text-[10px] font-black text-blood-300 ring-1 ring-blood-500/30">
                  <Sparkles className="h-2.5 w-2.5" />
                  Alt/Promo
                </span>
              )}
            </div>
            {parsedPid && (
              <a
                href={`https://www.tcgplayer.com/product/${parsedPid}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 pt-1 text-[11px] font-bold text-sky-400 hover:underline"
              >
                Verify on TCGplayer #{parsedPid}
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          <div className="space-y-2 rounded-2xl bg-emerald-500/[0.07] p-3 text-[11px] text-emerald-200/90 ring-1 ring-emerald-500/20">
            <p className="flex items-center gap-1.5 font-bold text-emerald-300">
              <Camera className="h-3.5 w-3.5 shrink-0" />
              Instant live sync
            </p>
            <p className="leading-relaxed text-zinc-300">
              Cards saved here immediately appear in Search, Inventory, Decks, Proxy Shop, and the{' '}
              <strong className="text-white">Camera Scanner</strong>, and auto-pull daily TCGplayer prices when linked to a Product ID.
            </p>
          </div>
        </aside>
      </div>

      {/* Saved Custom Cards Library */}
      <section className="space-y-4 rounded-3xl bg-ink-850/90 p-5 sm:p-6 ring-1 ring-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-white">
              Custom Added Cards <span className="ml-1 text-zinc-500">({customCards.length})</span>
            </h3>
            <p className="text-xs text-zinc-400">
              Cards manually added by admins are merged live with the main database for every player.
            </p>
          </div>
          {customCards.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                value={listQuery}
                onChange={(e) => setListQuery(e.target.value)}
                placeholder="Filter custom cards…"
                className="w-full rounded-xl bg-ink-900 py-2 pl-9 pr-3 text-xs text-white ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
              />
            </div>
          )}
        </div>

        {filteredCustom.length === 0 ? (
          <div className="rounded-2xl bg-ink-900/50 py-10 text-center ring-1 ring-white/[0.05]">
            <p className="text-sm font-bold text-zinc-300">
              {customCards.length === 0 ? 'No custom cards added yet' : 'No custom cards match that search'}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {customCards.length === 0
                ? 'Clone a base card above (like ST21-003 Sanji) or create a blank card to add missing promos.'
                : 'Try searching by card ID, name, or promo tag.'}
            </p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {filteredCustom.map((c) => {
              const priceInfo = getCardPrice(prices, c.id);
              const confirming = confirmDeleteId === c.id;
              return (
                <div
                  key={c.id}
                  className="flex items-center gap-3 rounded-2xl bg-ink-900/70 p-3 ring-1 ring-white/[0.07]"
                >
                  <CardImage card={c} className="h-20 w-14 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-black text-white">{c.name}</p>
                      {c.promoLabel && (
                        <span className="shrink-0 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-black text-amber-300 ring-1 ring-amber-400/30">
                          {c.promoLabel}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[11px] font-semibold text-zinc-400">
                      {c.id} · Display: {c.baseId} · {c.rarity}
                      {c.block != null ? ` · Block ${c.block}` : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {priceInfo?.effective ? (
                        <span className="font-bold text-emerald-400">
                          {formatPrice(priceInfo.effective)}
                        </span>
                      ) : (
                        <span className="text-zinc-500">No price yet</span>
                      )}
                      {c.productId && (
                        <a
                          href={`https://www.tcgplayer.com/product/${c.productId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 font-semibold text-sky-400 hover:underline"
                        >
                          TCG #{c.productId}
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1.5">
                    <button
                      type="button"
                      disabled={indexingId === c.id}
                      onClick={() => handleIndexForScanner(c)}
                      title={indexedCardIdSet.has(c.id) ? 'Re-index card for Card Scanner' : 'Add this card to live Card Scanner index'}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ring-1 transition disabled:opacity-50 ${
                        indexedCardIdSet.has(c.id)
                          ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/35 hover:bg-emerald-500/25'
                          : 'bg-sky-500/15 text-sky-200 ring-sky-400/35 hover:bg-sky-500/25'
                      }`}
                    >
                      {indexingId === c.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : indexedCardIdSet.has(c.id) ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <ScanLine className="h-3 w-3" />
                      )}
                      {indexedCardIdSet.has(c.id) ? 'Indexed' : 'Index'}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(c)}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-ink-800 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700 hover:text-white"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </button>
                    {confirming ? (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => handleDelete(c)}
                          className="rounded-lg bg-blood-500 px-2 py-1 text-[10px] font-black text-white"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg bg-ink-800 px-2 py-1 text-[10px] font-bold text-zinc-400"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(c.id)}
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-ink-800/70 px-2.5 py-1.5 text-[11px] font-bold text-zinc-400 ring-1 ring-white/10 hover:bg-blood-500/20 hover:text-blood-300"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
        </>
      )}
    </div>
  );
}
