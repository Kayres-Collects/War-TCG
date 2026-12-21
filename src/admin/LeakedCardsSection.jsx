import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eraser,
  ExternalLink,
  FolderPlus,
  ImagePlus,
  KeyRound,
  Loader2,
  Maximize2,
  Minimize2,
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
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { compressCardPhoto, sanitizeCardId, tcgplayerImageUrl } from '../lib/customCards';
import { removeCardWatermark } from '../lib/watermarkRemover';
import {
  adminCreateLeakGroup,
  adminDeleteLeakGroup,
  adminDeleteLeakedCard,
  adminDeleteLeakedCardsBatch,
  adminSaveLeakedCard
} from '../lib/leakedCards';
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
import { buildCardIndex } from '../lib/inventory';

const RARITY_OPTIONS = ['L', 'C', 'UC', 'R', 'SR', 'SEC', 'SP', 'TR', 'P', 'DON!!'];
const ATTRIBUTE_OPTIONS = ['Strike', 'Slash', 'Ranged', 'Special', 'Wisdom'];
const ALL_CATEGORIES = [...CATEGORY_NAMES, 'DON!!'];

const fieldCls =
  'w-full rounded-xl bg-ink-900/90 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-fuchsia-400/70';

const EMPTY_LEAK_FORM = {
  id: '',
  name: '',
  leakGroupId: '',
  isAlt: false,
  category: 'Character',
  rarity: 'R',
  block: '',
  colors: [],
  cost: '',
  power: '',
  counter: '',
  attributes: [],
  typesText: '',
  effect: '',
  trigger: '',
  imgInput: '',
  tcgInput: ''
};

function formFromLeakedCard(c) {
  const autoImg = c.productId ? tcgplayerImageUrl(c.productId) : '';
  return {
    id: c.id || '',
    name: c.name || '',
    leakGroupId: c.leakGroupId || '',
    isAlt: Boolean(c.isAlt),
    category: c.category || 'Character',
    rarity: c.rarity || 'R',
    block: c.block != null ? String(c.block) : '',
    colors: [...(c.colors || [])],
    cost: c.cost ?? '',
    power: c.power ?? '',
    counter: c.counter ?? '',
    attributes: [...(c.attributes || [])],
    typesText: (c.types || []).join(', '),
    effect: c.effect || '',
    trigger: c.trigger || '',
    imgInput: c.img && c.img !== autoImg ? c.img : '',
    tcgInput: c.productId ? String(c.productId) : ''
  };
}

export default function LeakedCardsSection({
  cards = [],
  baseCards = [],
  customCards = [],
  leakedCards = [],
  leakedGroups = [],
  scanSamples = [],
  incomingImage = null,
  onConsumeIncomingImage,
  adminUid
}) {
  const [groupFilter, setGroupFilter] = useState('all'); // 'all' | 'ungrouped' | groupId
  const [listQuery, setListQuery] = useState('');

  // New Leak Group form
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupSetCode, setGroupSetCode] = useState('');
  const [groupNote, setGroupNote] = useState('');
  const [groupBusy, setGroupBusy] = useState(false);

  // Add / Edit Leaked Card form
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(() =>
    incomingImage?.compressedDataUrl
      ? { ...EMPTY_LEAK_FORM, imgInput: incomingImage.compressedDataUrl }
      : EMPTY_LEAK_FORM
  );
  const [photoBusy, setPhotoBusy] = useState(false);
  const [wmBusy, setWmBusy] = useState(false);
  const [wmSkipped, setWmSkipped] = useState(false);
  const [preCleanSnapshot, setPreCleanSnapshot] = useState(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrStatus, setOcrStatus] = useState('');
  const [geminiKey, setGeminiKey] = useState(() => getSavedGeminiKey());
  const [geminiDraft, setGeminiDraft] = useState(() => getSavedGeminiKey());
  const [geminiModel, setGeminiModel] = useState(() => getSavedGeminiModel());
  const [showAiSettings, setShowAiSettings] = useState(false);
  const [originalPhotoUrl, setOriginalPhotoUrl] = useState(
    () => incomingImage?.hiResDataUrl || incomingImage?.compressedDataUrl || null
  );
  const [largePreview, setLargePreview] = useState(false);
  const [fullView, setFullView] = useState(null); // { src, title, fromComposer } | null
  const [fullViewZoom, setFullViewZoom] = useState(1);
  const [saving, setSaving] = useState(false);
  const [indexingId, setIndexingId] = useState(null);
  const [lastSavedCard, setLastSavedCard] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(() =>
    incomingImage?.compressedDataUrl
      ? `Loaded cleaned artwork${incomingImage.filename ? ` (${incomingImage.filename})` : ''} from Watermark Remover — click Auto-read or fill in card details.`
      : ''
  );
  const [deleteBanner, setDeleteBanner] = useState(null); // { where: 'group' | 'card', ok: boolean, text: string } | null
  const photoInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (originalPhotoUrl?.startsWith('blob:') && preCleanSnapshot?.originalPhotoUrl !== originalPhotoUrl) {
        URL.revokeObjectURL(originalPhotoUrl);
      }
    };
  }, [originalPhotoUrl, preCleanSnapshot]);

  useEffect(() => {
    if (!incomingImage?.compressedDataUrl) return;
    onConsumeIncomingImage?.();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [incomingImage, onConsumeIncomingImage]);

  useEffect(() => {
    if (!fullView) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setFullView(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullView]);

  const officialIdSet = useMemo(() => new Set(baseCards.map((c) => c.id)), [baseCards]);
  const protectedIdSet = useMemo(
    () => new Set([...baseCards, ...customCards].map((c) => c.id)),
    [baseCards, customCards]
  );
  const cardIndex = useMemo(() => buildCardIndex(cards), [cards]);
  const indexedCardIdSet = useMemo(() => new Set(scanSamples.map((s) => s.cardId)), [scanSamples]);
  const groupMap = useMemo(() => new Map(leakedGroups.map((g) => [g.id, g])), [leakedGroups]);

  const handleIndexForScanner = async (card) => {
    if (!card?.id || indexingId) return;
    setIndexingId(card.id);
    setError('');
    try {
      await adminIndexCardForScanner({ card, kind: 'catalog', note: 'Leaked card', adminUid });
      setNotice(`Indexed ${card.id} (${card.name}) — now live in Card Scanner!`);
    } catch (err) {
      setError(err?.message || 'Could not index leaked card. Make sure firestore.rules are published.');
    } finally {
      setIndexingId(null);
    }
  };

  const cardsByGroup = useMemo(() => {
    const map = new Map();
    const ungrouped = [];
    for (const c of leakedCards) {
      if (c.leakGroupId && groupMap.has(c.leakGroupId)) {
        const list = map.get(c.leakGroupId) ?? [];
        list.push(c);
        map.set(c.leakGroupId, list);
      } else {
        ungrouped.push(c);
      }
    }
    return { byId: map, ungrouped };
  }, [leakedCards, groupMap]);

  const replacedCards = useMemo(
    () => leakedCards.filter((c) => officialIdSet.has(c.id)),
    [leakedCards, officialIdSet]
  );

  const filteredCards = useMemo(() => {
    const q = listQuery.trim().toLowerCase();
    return leakedCards.filter((c) => {
      if (groupFilter === 'ungrouped' && c.leakGroupId && groupMap.has(c.leakGroupId)) return false;
      if (groupFilter !== 'all' && groupFilter !== 'ungrouped' && c.leakGroupId !== groupFilter) return false;
      if (q) {
        const hay = `${c.id} ${c.name} ${c.leakGroupName || ''} ${c.effect || ''} ${(c.types || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leakedCards, groupFilter, groupMap, listQuery]);

  const parsedPid = parseTcgplayerProductId(form.tcgInput);
  const resolvedImg = form.imgInput.trim() || (parsedPid ? tcgplayerImageUrl(parsedPid) : '');
  const highResImg = originalPhotoUrl || resolvedImg;
  const isDon = form.category === 'DON!!';

  const openComposerFullView = () => {
    if (!highResImg) return;
    setFullViewZoom(1);
    setFullView({
      src: highResImg,
      title: [sanitizeCardId(form.id), form.name.trim()].filter(Boolean).join(' · ') || 'Leaked Card Reference',
      fromComposer: true
    });
  };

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

  const selectGroupForNewCard = (g) => {
    setEditingId(null);
    setOriginalPhotoUrl(null);
    setError('');
    setNotice('');
    setForm({
      ...EMPTY_LEAK_FORM,
      leakGroupId: g?.id || '',
      id: g?.setCode ? `${g.setCode}-` : ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startEdit = (c) => {
    setEditingId(c.id);
    setOriginalPhotoUrl(null);
    setPreCleanSnapshot(null);
    setWmSkipped(false);
    setForm(formFromLeakedCard(c));
    setError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
      setError(err?.message || 'Could not process image.');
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

  const handleSaveAiKey = (e) => {
    e.preventDefault();
    const saved = saveGeminiKey(geminiDraft);
    saveGeminiModel(geminiModel);
    setGeminiKey(saved);
    setGeminiDraft(saved);
    setShowAiSettings(false);
    setNotice(saved ? 'Google AI Studio key saved on this browser — Auto-read will now use Gemini Vision.' : 'API key cleared — Auto-read will use local Tesseract OCR.');
  };

  const handleAutoRead = async () => {
    if (!highResImg || ocrBusy) return;
    const useGemini = Boolean(geminiKey);
    setOcrBusy(true);
    setOcrStatus(useGemini ? 'Contacting Gemini AI…' : 'Starting OCR…');
    setError('');
    setNotice('');
    try {
      let result;
      if (useGemini) {
        result = await readCardWithGemini(highResImg, {
          apiKey: geminiKey,
          model: geminiModel,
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
      if (result.id) {
        patch.id = result.id;
        filled.push('ID');
      } else if (result.setCode && !form.id.trim()) {
        patch.id = `${result.setCode}-`;
        filled.push('Set Code');
      }
      if (result.setCode && !form.leakGroupId) {
        const matchedGroup = leakedGroups.find(
          (g) => g.setCode && g.setCode.toUpperCase() === result.setCode.toUpperCase()
        );
        if (matchedGroup) {
          patch.leakGroupId = matchedGroup.id;
          filled.push('Group');
        }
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
      if (useGemini && typeof result.isAlt === 'boolean') {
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
        const engineLabel = useGemini ? 'Gemini AI' : 'Local OCR';
        setNotice(`${engineLabel} filled ${filled.length} fields (${filled.join(', ')}) — double-check and save.`);
      } else {
        setError('Could not read clear text from that image. Try a sharper card image or add a free Google AI Studio key.');
      }
    } catch (err) {
      setError(err?.message || 'Auto-read failed on this image.');
    } finally {
      setOcrBusy(false);
      setOcrStatus('');
    }
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!groupName.trim() || groupBusy) return;
    setGroupBusy(true);
    try {
      const newId = await adminCreateLeakGroup({
        name: groupName,
        setCode: groupSetCode,
        note: groupNote,
        adminUid
      });
      const code = groupSetCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
      setGroupName('');
      setGroupSetCode('');
      setGroupNote('');
      setShowGroupForm(false);
      // Automatically select the newly created group in the card composer.
      setForm((prev) => ({
        ...prev,
        leakGroupId: newId,
        id: prev.id || (code ? `${code}-` : '')
      }));
    } catch (err) {
      alert(err?.message || 'Could not create leak group. Make sure firestore.rules are published.');
    } finally {
      setGroupBusy(false);
    }
  };

  const reportCleanup = (where, actionLabel, cleanup) => {
    if (cleanup?.blockedDecks > 0) {
      setDeleteBanner({
        where,
        ok: false,
        text: `${actionLabel}, but Firestore blocked removing ${cleanup.blockedDecks} player ${cleanup.blockedDecks === 1 ? 'deck' : 'decks'} — publish the updated firestore.rules in Firebase Console first.`
      });
      return;
    }
    if (cleanup?.removedDecks > 0) {
      setDeleteBanner({
        where,
        ok: true,
        text: `${actionLabel} — removed ${cleanup.removedDecks} ${cleanup.removedDecks === 1 ? 'deck' : 'decks'} using that leader and sent copyable backup ${cleanup.removedDecks === 1 ? 'decklist' : 'decklists'} to ${cleanup.notifiedUsers} ${cleanup.notifiedUsers === 1 ? 'player' : 'players'}' Notifications.`
      });
    } else {
      setDeleteBanner({ where, ok: true, text: `${actionLabel}.` });
    }
  };

  const handleDeleteGroup = async (g) => {
    const cardsIn = cardsByGroup.byId.get(g.id) ?? [];
    const unreplacedLeaders = cardsIn.filter((c) => c.category === 'Leader' && !protectedIdSet.has(c.id));
    const deckNote = unreplacedLeaders.length
      ? `\n\nAny player decks using ${unreplacedLeaders.length === 1 ? 'the unreplaced leaked leader' : `${unreplacedLeaders.length} unreplaced leaked leaders`} in this group will be removed and backed up to their owners' Notifications.`
      : '';
    const msg = cardsIn.length
      ? `Delete leak group "${g.name}" AND permanently remove all ${cardsIn.length} leaked ${cardsIn.length === 1 ? 'card' : 'cards'} inside it?${deckNote}`
      : `Delete empty leak group "${g.name}"?`;
    if (!confirm(msg)) return;
    setDeleteBanner(null);
    try {
      const cleanup = await adminDeleteLeakGroup(g.id, cardsIn, {
        groupName: g.name,
        protectedIdSet,
        cardIndex,
        adminUid
      });
      if (groupFilter === g.id) setGroupFilter('all');
      if (form.leakGroupId === g.id) setForm((prev) => ({ ...prev, leakGroupId: '' }));
      reportCleanup('group', `Deleted leak group "${g.name}"`, cleanup);
    } catch (err) {
      alert(err?.message || 'Could not delete leak group.');
    }
  };

  const handleCleanupReplaced = async () => {
    if (!replacedCards.length) return;
    if (!confirm(`Delete all ${replacedCards.length} leaked cards that have already been officially released?`)) return;
    setDeleteBanner(null);
    try {
      const cleanup = await adminDeleteLeakedCardsBatch(replacedCards, {
        label: 'officially released',
        protectedIdSet,
        cardIndex,
        adminUid
      });
      reportCleanup('group', `Cleaned up ${replacedCards.length} officially released leaked ${replacedCards.length === 1 ? 'card' : 'cards'}`, cleanup);
    } catch (err) {
      alert(err?.message || 'Could not clean up replaced leaked cards.');
    }
  };

  const handleDeleteCard = async (c) => {
    const willRemoveDecks = c.category === 'Leader' && !protectedIdSet.has(c.id);
    const msg = willRemoveDecks
      ? `Delete leaked leader ${c.id} (${c.name})?\n\nAny player decks using this leader will be removed and their owners will receive a copyable decklist in Notifications.`
      : `Delete leaked card ${c.id} (${c.name})?`;
    if (!confirm(msg)) return;
    setDeleteBanner(null);
    try {
      const cleanup = await adminDeleteLeakedCard(c.id, {
        name: c.name,
        category: c.category,
        card: c,
        protectedIdSet,
        cardIndex,
        adminUid
      });
      reportCleanup('card', `Deleted leaked card ${c.id} (${c.name})`, cleanup);
    } catch (err) {
      alert(err?.message || 'Could not delete leaked card.');
    }
  };

  const saveCard = async (keepAdding = false) => {
    setError('');
    setNotice('');
    const cleanId = sanitizeCardId(form.id);
    if (!cleanId) {
      setError('Enter a Card ID (e.g. OP14-001) so official sync can replace it automatically later.');
      return;
    }
    if (!form.name.trim()) {
      setError('Enter the card name.');
      return;
    }
    if (!resolvedImg) {
      setError('Upload the leaked card art or paste an image URL.');
      return;
    }

    const group = form.leakGroupId ? groupMap.get(form.leakGroupId) : null;
    const types = form.typesText
      .split(/[,/]/)
      .map((t) => t.trim())
      .filter(Boolean);

    setSaving(true);
    try {
      const saved = await adminSaveLeakedCard({
        card: {
          id: cleanId,
          baseId: isDon ? 'DON!!' : cleanId.split('_')[0],
          name: form.name.trim(),
          isAlt: isDon ? false : form.isAlt,
          category: form.category,
          rarity: isDon ? 'DON!!' : form.rarity,
          block: isDon ? null : form.block,
          colors: form.colors,
          cost: form.cost,
          power: form.power,
          counter: form.counter,
          attributes: form.attributes,
          types,
          effect: form.effect,
          trigger: form.trigger,
          img: resolvedImg,
          productId: parsedPid || null,
          leakGroupId: group?.id || '',
          leakGroupName: group?.name || '',
          leakSetCode: group?.setCode || ''
        },
        adminUid,
        isEdit: Boolean(editingId),
        previousId: editingId
      });

      setLastSavedCard(saved);
      setEditingId(null);
      setOriginalPhotoUrl(null);
      if (keepAdding) {
        setForm({
          ...EMPTY_LEAK_FORM,
          leakGroupId: group?.id || '',
          block: form.block,
          id: group?.setCode ? `${group.setCode}-` : ''
        });
        setNotice(`Added ${saved.id} (${saved.name}) — ready for the next card.`);
      } else {
        setForm({
          ...EMPTY_LEAK_FORM,
          leakGroupId: group?.id || ''
        });
        setNotice(`${editingId ? 'Updated' : 'Added'} leaked card ${saved.id} (${saved.name}) live in the database.`);
      }
    } catch (err) {
      setError(err?.message || 'Could not save leaked card. Make sure firestore.rules are published.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={onUploadPhoto} />

      {/* Officially Released Cleanup Banner */}
      {replacedCards.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-emerald-500/15 p-4 ring-1 ring-emerald-500/35">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
            <div>
              <p className="text-sm font-black text-emerald-200">
                {replacedCards.length} leaked {replacedCards.length === 1 ? 'card is' : 'cards are'} now officially released!
              </p>
              <p className="text-xs text-emerald-200/80">
                The live database is already showing the official printings automatically. You can safely delete these old leak records now.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCleanupReplaced}
            className="shrink-0 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black text-ink-950 transition hover:bg-emerald-400 active:scale-95"
          >
            Clean up {replacedCards.length} replaced
          </button>
        </div>
      )}

      {/* ---- Leak Groups Manager ---- */}
      <section className="space-y-3 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-black text-white">
              <Sparkles className="h-4 w-4 text-fuchsia-400" /> Leak Groups ({leakedGroups.length})
            </h2>
            <p className="text-xs text-zinc-400">
              Organize temporary leaked cards by upcoming set so you can delete an entire group in one click once the official set syncs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowGroupForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-500/20 px-3 py-2 text-xs font-black text-fuchsia-200 ring-1 ring-fuchsia-400/35 transition hover:bg-fuchsia-500/30"
          >
            <FolderPlus className="h-3.5 w-3.5" /> New Leak Group
          </button>
        </div>

        {deleteBanner?.where === 'group' && (
          <div
            className={`flex items-start justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-semibold ring-1 ${
              deleteBanner.ok
                ? 'bg-emerald-500/15 text-emerald-200 ring-emerald-500/35'
                : 'bg-blood-500/15 text-blood-200 ring-blood-500/35'
            }`}
          >
            <span>{deleteBanner.text}</span>
            <button
              type="button"
              onClick={() => setDeleteBanner(null)}
              aria-label="Dismiss notice"
              className="shrink-0 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {showGroupForm && (
          <form
            onSubmit={handleCreateGroup}
            className="grid gap-2.5 rounded-2xl bg-ink-900/90 p-3.5 ring-1 ring-fuchsia-400/35 sm:grid-cols-12 animate-fade-in"
          >
            <input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value.slice(0, 60))}
              placeholder="Group name (e.g. OP14 Leaks)"
              className={`${fieldCls} sm:col-span-4`}
            />
            <input
              value={groupSetCode}
              onChange={(e) => setGroupSetCode(e.target.value.toUpperCase().slice(0, 16))}
              placeholder="Set code (e.g. OP14)"
              className={`${fieldCls} font-mono sm:col-span-3`}
            />
            <input
              value={groupNote}
              onChange={(e) => setGroupNote(e.target.value.slice(0, 180))}
              placeholder="Optional note (e.g. Releases March)"
              className={`${fieldCls} sm:col-span-3`}
            />
            <button
              type="submit"
              disabled={groupBusy || !groupName.trim()}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-white px-3 py-2 text-xs font-black text-ink-950 disabled:opacity-40 sm:col-span-2"
            >
              <Check className="h-3.5 w-3.5" /> {groupBusy ? 'Adding…' : 'Create'}
            </button>
          </form>
        )}

        {leakedGroups.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/10 bg-ink-900/40 px-4 py-5 text-center text-xs text-zinc-500">
            No leak groups yet. Create one like “OP14 Leaks” to bundle upcoming reveals together.
          </p>
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {leakedGroups.map((g) => {
              const list = cardsByGroup.byId.get(g.id) ?? [];
              const officialCount = list.filter((c) => officialIdSet.has(c.id)).length;
              const active = groupFilter === g.id;
              return (
                <div
                  key={g.id}
                  className={`flex flex-col justify-between gap-2.5 rounded-2xl bg-ink-900/90 p-3.5 ring-1 transition ${
                    active ? 'ring-fuchsia-400/60' : 'ring-white/10'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => setGroupFilter((cur) => (cur === g.id ? 'all' : g.id))}
                        className="truncate text-sm font-black text-white hover:text-fuchsia-300"
                      >
                        {g.name}
                      </button>
                      <div className="flex items-center gap-1">
                        {g.setCode && (
                          <span className="rounded-md bg-fuchsia-500/20 px-1.5 py-0.5 font-mono text-[10px] font-black text-fuchsia-200 ring-1 ring-fuchsia-400/30">
                            {g.setCode}
                          </span>
                        )}
                        <span className="rounded-md bg-ink-800 px-1.5 py-0.5 text-[10px] font-bold text-zinc-300 tabular-nums">
                          {list.length} {list.length === 1 ? 'card' : 'cards'}
                        </span>
                      </div>
                    </div>
                    {g.note && <p className="mt-1 text-[11px] text-zinc-400">{g.note}</p>}
                    {officialCount > 0 && (
                      <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black text-emerald-300 ring-1 ring-emerald-500/30">
                        <CheckCircle2 className="h-3 w-3" /> {officialCount} officially synced
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 border-t border-white/5 pt-2">
                    <button
                      type="button"
                      onClick={() => selectGroupForNewCard(g)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-ink-800 py-1.5 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700"
                    >
                      <Plus className="h-3 w-3" /> Add card
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGroup(g)}
                      className="inline-flex items-center gap-1 rounded-xl bg-blood-500/15 px-2.5 py-1.5 text-[11px] font-black text-blood-300 ring-1 ring-blood-500/30 hover:bg-blood-500/25"
                    >
                      <Trash2 className="h-3 w-3" /> Delete group
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ---- Add / Edit Leaked Card Composer ---- */}
      <section className="space-y-4 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-white">
              {editingId ? `Edit Leaked Card · ${editingId}` : 'Add Temporary Leaked Card'}
            </h2>
            <p className="text-xs text-zinc-400">
              Use the upcoming card’s real ID (e.g. <code className="font-mono text-fuchsia-300">OP14-001</code>) so it automatically swaps to the official card when you run <code className="font-mono">npm run sync-cards</code>. TCGplayer link is optional.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setGeminiDraft(geminiKey);
                setShowAiSettings((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black ring-1 transition ${
                geminiKey
                  ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/35 hover:bg-emerald-500/25'
                  : 'bg-ink-800 text-zinc-300 ring-white/10 hover:text-white'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              {geminiKey ? 'Gemini AI Active' : 'Add Google AI Key'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setOriginalPhotoUrl(null);
                  setForm(EMPTY_LEAK_FORM);
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-ink-800 px-3 py-1.5 text-xs font-bold text-zinc-300 ring-1 ring-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" /> Cancel edit
              </button>
            )}
          </div>
        </div>

        {showAiSettings && (
          <form
            onSubmit={handleSaveAiKey}
            className="space-y-3 rounded-2xl bg-ink-900/95 p-4 ring-1 ring-sky-400/30"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-black text-white">
                  <Sparkles className="h-3.5 w-3.5 text-sky-400" />
                  Google AI Studio (Gemini Vision) Reader
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                  Saved <strong className="text-zinc-200">only in this browser</strong> (never uploaded to GitHub or visible to players). When set, <strong className="text-zinc-200">Auto-read card</strong> uses Gemini Vision (~99% accurate, reads bottom-right ID/rarity &amp; translates Japanese leaks). Leave blank to use free local Tesseract OCR.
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

            <div className="grid gap-2.5 sm:grid-cols-[1fr_240px]">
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
                    <option key={m.id} value={m.id}>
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
                  type="submit"
                  className="rounded-xl bg-sky-500 px-4 py-1.5 text-xs font-black text-ink-950 hover:bg-sky-400"
                >
                  Save key locally
                </button>
              </div>
            </div>
          </form>
        )}

        <div className={`grid gap-5 ${largePreview && highResImg ? 'lg:grid-cols-[360px_1fr]' : 'lg:grid-cols-[200px_1fr]'}`}>
          {/* Card Preview & Photo Upload */}
          <div className={`space-y-2.5 ${largePreview && highResImg ? 'lg:sticky lg:top-20 lg:self-start' : ''}`}>
            <div
              className={`relative mx-auto aspect-[63/88] overflow-hidden rounded-2xl bg-ink-900 ring-1 ring-white/15 ${
                largePreview && highResImg ? 'w-full max-w-[360px]' : 'w-44 lg:w-full'
              }`}
            >
              {highResImg ? (
                <button
                  type="button"
                  onClick={openComposerFullView}
                  title="Click to inspect full card"
                  className="group relative block h-full w-full cursor-zoom-in focus-visible:outline-2 focus-visible:outline-fuchsia-400"
                >
                  <img
                    src={highResImg}
                    alt={form.name || 'Leaked preview'}
                    className="h-full w-full object-contain bg-black"
                  />
                  <span className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center opacity-0 transition group-hover:opacity-100">
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/85 px-2.5 py-1 text-[10px] font-black text-white shadow-lg ring-1 ring-white/20 backdrop-blur-sm">
                      <ZoomIn className="h-3 w-3 text-fuchsia-300" />
                      Click for full view
                    </span>
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-zinc-400 hover:text-white"
                >
                  {photoBusy ? <Loader2 className="h-7 w-7 animate-spin text-fuchsia-400" /> : <ImagePlus className="h-7 w-7 text-fuchsia-400" />}
                  <span className="text-xs font-bold">{photoBusy ? 'Compressing…' : 'Upload Leaked Art'}</span>
                </button>
              )}
              {!highResImg && (
                <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-fuchsia-500/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white ring-1 ring-white/25">
                  Leaked
                </span>
              )}
            </div>

            {highResImg && (
              <>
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

                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={wmBusy || photoBusy || ocrBusy}
                    onClick={() => handleRemoveWatermark(false)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 px-2.5 py-2 text-[11px] font-black text-emerald-300 ring-1 ring-emerald-500/35 transition hover:bg-emerald-500/25 active:scale-[0.98] disabled:opacity-50"
                  >
                    {wmBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eraser className="h-3.5 w-3.5" />}
                    {wmBusy ? 'Cleaning…' : 'Remove SAMPLE'}
                  </button>
                  {preCleanSnapshot && (
                    <button
                      type="button"
                      onClick={handleUndoWatermark}
                      title="Restore original image"
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-ink-800 px-2.5 py-2 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700 hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Undo
                    </button>
                  )}
                </div>

                {wmSkipped && (
                  <button
                    type="button"
                    disabled={wmBusy}
                    onClick={() => handleRemoveWatermark(true)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-black text-amber-300 ring-1 ring-amber-400/35 transition hover:bg-amber-500/25 disabled:opacity-50"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Force remove SAMPLE anyway
                  </button>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={openComposerFullView}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-fuchsia-500/15 px-2.5 py-2 text-[11px] font-black text-fuchsia-200 ring-1 ring-fuchsia-400/35 hover:bg-fuchsia-500/25"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                    Full view
                  </button>
                  <button
                    type="button"
                    onClick={() => setLargePreview((v) => !v)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-black ring-1 transition ${
                      largePreview
                        ? 'bg-white text-ink-950 ring-white'
                        : 'bg-ink-900 text-zinc-300 ring-white/10 hover:bg-ink-800 hover:text-white'
                    }`}
                  >
                    {largePreview ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                    {largePreview ? 'Compact' : 'Large side'}
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              disabled={photoBusy}
              onClick={() => photoInputRef.current?.click()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-ink-900 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-800"
            >
              <Upload className="h-3.5 w-3.5 text-fuchsia-400" />
              {photoBusy ? 'Compressing…' : resolvedImg ? 'Replace image' : 'Upload image'}
            </button>

            <input
              value={form.imgInput.startsWith('data:') ? '' : form.imgInput}
              onChange={(e) => setField({ imgInput: e.target.value })}
              placeholder="Or paste image URL…"
              className={fieldCls}
            />
          </div>

          {/* Card Metadata Fields */}
          <div className="space-y-3">
            <div className="grid gap-2.5 sm:grid-cols-3">
              <label className="space-y-1">
                <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">Leak Group</span>
                <select
                  value={form.leakGroupId}
                  onChange={(e) => {
                    const gid = e.target.value;
                    const g = groupMap.get(gid);
                    setField({
                      leakGroupId: gid,
                      id: !form.id && g?.setCode ? `${g.setCode}-` : form.id
                    });
                  }}
                  className={fieldCls}
                >
                  <option value="">Ungrouped</option>
                  {leakedGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                      {g.setCode ? ` (${g.setCode})` : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">Card ID *</span>
                <input
                  value={form.id}
                  onChange={(e) => setField({ id: e.target.value.toUpperCase() })}
                  placeholder="OP14-001 (or OP14-001_p1)"
                  className={`${fieldCls} font-mono`}
                />
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">Card Name *</span>
                <input
                  value={form.name}
                  onChange={(e) => setField({ name: e.target.value })}
                  placeholder="Monkey.D.Luffy"
                  className={fieldCls}
                />
              </label>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-4">
              <label className="space-y-1">
                <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">Category</span>
                <select
                  value={form.category}
                  onChange={(e) => setField({ category: e.target.value })}
                  className={fieldCls}
                >
                  {ALL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">Rarity</span>
                <select
                  value={form.rarity}
                  disabled={isDon}
                  onChange={(e) => setField({ rarity: e.target.value })}
                  className={fieldCls}
                >
                  {RARITY_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">Block #</span>
                <select
                  value={isDon ? '' : form.block}
                  disabled={isDon}
                  onChange={(e) => setField({ block: e.target.value })}
                  className={fieldCls}
                >
                  <option value="">None</option>
                  {BLOCK_OPTIONS.map((b) => (
                    <option key={b} value={b}>
                      Block {b}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex cursor-pointer items-center gap-2 self-end rounded-xl bg-ink-900/90 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10">
                <input
                  type="checkbox"
                  disabled={isDon}
                  checked={form.isAlt}
                  onChange={(e) => setField({ isAlt: e.target.checked })}
                  className="h-4 w-4 accent-fuchsia-400"
                />
                <span>Alt art / Parallel</span>
              </label>
            </div>

            {!isDon && (
              <>
                <div className="space-y-1">
                  <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">Colors</span>
                  <div className="flex flex-wrap gap-1.5">
                    {COLOR_NAMES.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => toggleInList('colors', col)}
                        className={`rounded-xl px-2.5 py-1 text-xs font-bold ring-1 transition ${
                          form.colors.includes(col)
                            ? 'bg-white text-ink-950 ring-white'
                            : 'bg-ink-900 text-zinc-400 ring-white/10 hover:text-zinc-200'
                        }`}
                      >
                        {col}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <label className="space-y-1">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                      {form.category === 'Leader' ? 'Life' : 'Cost'}
                    </span>
                    <input
                      type="number"
                      value={form.cost}
                      onChange={(e) => setField({ cost: e.target.value })}
                      placeholder="e.g. 5"
                      className={fieldCls}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">Power</span>
                    <input
                      type="number"
                      step={1000}
                      value={form.power}
                      onChange={(e) => setField({ power: e.target.value })}
                      placeholder="e.g. 6000"
                      className={fieldCls}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">Counter</span>
                    <input
                      type="number"
                      step={1000}
                      value={form.counter}
                      onChange={(e) => setField({ counter: e.target.value })}
                      placeholder="e.g. 1000"
                      className={fieldCls}
                    />
                  </label>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">Attributes</span>
                    <div className="flex flex-wrap gap-1">
                      {ATTRIBUTE_OPTIONS.map((attr) => (
                        <button
                          key={attr}
                          type="button"
                          onClick={() => toggleInList('attributes', attr)}
                          className={`rounded-lg px-2 py-1 text-[11px] font-bold ring-1 transition ${
                            form.attributes.includes(attr)
                              ? 'bg-white text-ink-950 ring-white'
                              : 'bg-ink-900 text-zinc-400 ring-white/10 hover:text-zinc-200'
                          }`}
                        >
                          {attr}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="space-y-1">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                      Types / Traits (comma separated)
                    </span>
                    <input
                      value={form.typesText}
                      onChange={(e) => setField({ typesText: e.target.value })}
                      placeholder="Straw Hat Crew, Supernovas"
                      className={fieldCls}
                    />
                  </label>
                </div>
              </>
            )}

            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">Effect text</span>
                <textarea
                  rows={3}
                  value={form.effect}
                  onChange={(e) => setField({ effect: e.target.value })}
                  placeholder="[On Play] Draw 1 card…"
                  className={fieldCls}
                />
              </label>

              <div className="space-y-2.5">
                {!isDon && (
                  <label className="block space-y-1">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                      Trigger (optional)
                    </span>
                    <input
                      value={form.trigger}
                      onChange={(e) => setField({ trigger: e.target.value })}
                      placeholder="[Trigger] Play this card."
                      className={fieldCls}
                    />
                  </label>
                )}
                <label className="block space-y-1">
                  <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    TCGplayer URL / ID (optional)
                  </span>
                  <input
                    value={form.tcgInput}
                    onChange={(e) => setField({ tcgInput: e.target.value })}
                    placeholder="Leave blank if unreleased"
                    className={fieldCls}
                  />
                </label>
              </div>
            </div>

            {error && <p className="text-xs font-bold text-blood-300">{error}</p>}
            {notice && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/30">
                <span>{notice}</span>
                {lastSavedCard && (
                  <button
                    type="button"
                    disabled={indexingId === lastSavedCard.id}
                    onClick={() => handleIndexForScanner(lastSavedCard)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-500/20 px-2.5 py-1 text-[11px] font-black text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/30 disabled:opacity-50"
                  >
                    {indexingId === lastSavedCard.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <ScanLine className="h-3 w-3" />
                    )}
                    {indexedCardIdSet.has(lastSavedCard.id) ? 'Re-index Scanner' : 'Index for Scanner'}
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {!editingId && (
                <button
                  type="button"
                  disabled={saving || photoBusy}
                  onClick={() => saveCard(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-ink-800 px-4 py-2 text-xs font-black text-zinc-100 ring-1 ring-white/10 hover:bg-ink-700 disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" /> Save & add another
                </button>
              )}
              <button
                type="button"
                disabled={saving || photoBusy}
                onClick={() => saveCard(false)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-500 to-blood-500 px-5 py-2 text-xs font-black text-white shadow-md shadow-fuchsia-600/20 ring-1 ring-white/15 transition hover:brightness-110 active:scale-95 disabled:opacity-40"
              >
                <Check className="h-4 w-4" />
                {saving ? 'Saving…' : editingId ? 'Save changes' : 'Add leaked card'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ---- Leaked Cards List ---- */}
      <section className="space-y-3 rounded-3xl bg-ink-850 p-4 sm:p-5 ring-1 ring-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-black text-white">
            Active Leaked Cards ({filteredCards.length}
            {filteredCards.length !== leakedCards.length ? ` of ${leakedCards.length}` : ''})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                value={listQuery}
                onChange={(e) => setListQuery(e.target.value)}
                placeholder="Search leaks…"
                className="rounded-xl bg-ink-900 py-1.5 pl-8 pr-3 text-xs text-white ring-1 ring-white/10 placeholder:text-zinc-500"
              />
            </div>
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="rounded-xl bg-ink-900 px-2.5 py-1.5 text-xs font-bold text-zinc-200 ring-1 ring-white/10"
            >
              <option value="all">All groups ({leakedCards.length})</option>
              {leakedGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({(cardsByGroup.byId.get(g.id) ?? []).length})
                </option>
              ))}
              {cardsByGroup.ungrouped.length > 0 && (
                <option value="ungrouped">Ungrouped ({cardsByGroup.ungrouped.length})</option>
              )}
            </select>
          </div>
        </div>

        {deleteBanner?.where === 'card' && (
          <div
            className={`flex items-start justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-semibold ring-1 ${
              deleteBanner.ok
                ? 'bg-emerald-500/15 text-emerald-200 ring-emerald-500/35'
                : 'bg-blood-500/15 text-blood-200 ring-blood-500/35'
            }`}
          >
            <span>{deleteBanner.text}</span>
            <button
              type="button"
              onClick={() => setDeleteBanner(null)}
              aria-label="Dismiss notice"
              className="shrink-0 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {filteredCards.length === 0 ? (
          <p className="rounded-2xl bg-ink-900/60 py-8 text-center text-xs text-zinc-500">
            {leakedCards.length ? 'No leaked cards match this filter.' : 'No leaked cards added yet.'}
          </p>
        ) : (
          <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {filteredCards.map((c) => {
              const isOfficial = officialIdSet.has(c.id);
              return (
                <li
                  key={c.id}
                  className={`flex gap-3 rounded-2xl bg-ink-900/90 p-2.5 ring-1 ${
                    isOfficial ? 'ring-emerald-500/40' : 'ring-white/10'
                  }`}
                >
                  <button
                    type="button"
                    disabled={!c.img}
                    onClick={() => {
                      if (!c.img) return;
                      setFullViewZoom(1);
                      setFullView({ src: c.img, title: `${c.id} · ${c.name}`, fromComposer: false });
                    }}
                    title={c.img ? 'Click to inspect full card' : undefined}
                    className={`relative aspect-[63/88] w-16 shrink-0 overflow-hidden rounded-xl bg-black ring-1 ring-white/15 ${
                      c.img ? 'cursor-zoom-in transition hover:ring-fuchsia-400/60' : ''
                    }`}
                  >
                    {c.img && <img src={c.img} alt={c.name} className="h-full w-full object-cover" />}
                    <span className="absolute left-1 top-1 rounded bg-fuchsia-500/95 px-1 py-0.5 text-[8px] font-black uppercase text-white">
                      Leak
                    </span>
                  </button>
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="font-mono text-[11px] font-black text-blood-400">{c.id}</span>
                        {c.leakGroupName && (
                          <span className="truncate rounded bg-fuchsia-500/15 px-1.5 py-0.5 text-[10px] font-bold text-fuchsia-200">
                            {c.leakGroupName}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs font-black text-white">{c.name}</p>
                      <p className="text-[10px] text-zinc-400">
                        {c.category} · {c.rarity}
                        {c.block != null ? ` · Block ${c.block}` : ''}
                        {c.colors?.length ? ` · ${c.colors.join('/')}` : ''}
                      </p>
                      {isOfficial && (
                        <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black text-emerald-300 ring-1 ring-emerald-500/30">
                          <CheckCircle2 className="h-3 w-3" /> Official released (replaced)
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={indexingId === c.id}
                        onClick={() => handleIndexForScanner(c)}
                        title={indexedCardIdSet.has(c.id) ? 'Re-index leaked card for Card Scanner' : 'Add leaked card to live Card Scanner index'}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ring-1 transition disabled:opacity-50 ${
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
                        className="inline-flex items-center gap-1 rounded-lg bg-ink-800 px-2.5 py-1 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCard(c)}
                        className="inline-flex items-center gap-1 rounded-lg bg-ink-800 px-2.5 py-1 text-[11px] font-bold text-zinc-400 ring-1 ring-white/10 hover:text-blood-300"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ---- Full Card Reference Lightbox ---- */}
      {fullView && (
        <div
          role="dialog"
          aria-label={fullView.title}
          onClick={() => setFullView(null)}
          className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3 sm:p-5 backdrop-blur-md animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 pb-3"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-black text-white">{fullView.title}</p>
              <p className="text-[11px] text-zinc-400">Click image to cycle zoom · Press Esc or click outside to close</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center rounded-xl bg-ink-900 p-1 ring-1 ring-white/15">
                {[1, 1.5, 2].map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setFullViewZoom(z)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-black transition ${
                      fullViewZoom === z ? 'bg-fuchsia-500 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {z}×
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setFullViewZoom((z) => (z >= 2 ? 1 : z === 1 ? 1.5 : 2))}
                aria-label={fullViewZoom >= 2 ? 'Zoom out' : 'Zoom in'}
                className="grid h-8 w-8 place-items-center rounded-xl bg-ink-900 text-zinc-200 ring-1 ring-white/15 hover:bg-ink-800"
              >
                {fullViewZoom >= 2 ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
              </button>
              {fullView.fromComposer && (
                <button
                  type="button"
                  onClick={() => {
                    setLargePreview(true);
                    setFullView(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-ink-900 px-3 py-1.5 text-xs font-black text-fuchsia-200 ring-1 ring-fuchsia-400/35 hover:bg-ink-800"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Pin large next to form
                </button>
              )}
              <button
                type="button"
                onClick={() => setFullView(null)}
                aria-label="Close full view"
                className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-black text-ink-950 hover:bg-zinc-200"
              >
                <X className="h-3.5 w-3.5" /> Close
              </button>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto">
            <img
              src={fullView.src}
              alt={fullView.title}
              onClick={(e) => {
                e.stopPropagation();
                setFullViewZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1));
              }}
              style={{
                maxHeight: fullViewZoom === 1 ? '82vh' : 'none',
                width: fullViewZoom === 1 ? 'auto' : `${Math.round(460 * fullViewZoom)}px`
              }}
              className={`max-w-full rounded-2xl object-contain shadow-2xl shadow-black ring-1 ring-white/20 transition-all ${
                fullViewZoom >= 2 ? 'cursor-zoom-out' : 'cursor-zoom-in'
              }`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
