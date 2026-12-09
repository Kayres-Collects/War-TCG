import { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  FolderKanban,
  FolderPlus,
  Layers,
  LayoutGrid,
  Lightbulb,
  List,
  MessageSquarePlus,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import {
  AREA_LABEL,
  FEATURE_AREAS,
  FEATURE_PRIORITIES,
  FEATURE_STAGES,
  GROUP_COLORS,
  GROUP_COLOR_MAP,
  STAGE_MAP,
  adminAddFeatureNote,
  adminCreateFeatureGroup,
  adminCreateFeatureIdea,
  adminDeleteFeatureGroup,
  adminDeleteFeatureNote,
  adminDeleteFeatureRequest,
  adminUpdateFeatureRequest
} from '../lib/featureRequests';

function fmtDateTime(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

function fmtTargetDate(isoDate) {
  if (!isoDate) return '';
  const parts = String(isoDate).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function FeatureCard({ item, groups, groupMap, adminUid, adminName, compact = false, onSelectUid, onSelectGroup }) {
  const [expanded, setExpanded] = useState(!compact);
  const [notesOpen, setNotesOpen] = useState((item.notes?.length ?? 0) > 0 && !compact);
  const [noteInput, setNoteInput] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [busy, setBusy] = useState(false);

  // Inline edit title/description for refining admin ideas or clarifying requests.
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(item.title || '');
  const [editDesc, setEditDesc] = useState(item.description || '');

  const stage = STAGE_MAP[item.status] ?? STAGE_MAP.pending;
  const priority = FEATURE_PRIORITIES[item.priority] ?? FEATURE_PRIORITIES.medium;
  const group = item.groupId ? groupMap.get(item.groupId) : null;
  const groupTone = group ? (GROUP_COLOR_MAP[group.color] ?? GROUP_COLOR_MAP.amber) : null;
  const isAdminIdea = item.origin === 'admin';
  const notes = Array.isArray(item.notes) ? item.notes : [];

  const updateField = async (patch, logDetail = '') => {
    setBusy(true);
    try {
      await adminUpdateFeatureRequest({ id: item.id, patch, logDetail, title: item.title, adminUid });
    } catch (err) {
      alert(err?.message || 'Failed to update item.');
    } finally {
      setBusy(false);
    }
  };

  const handleStageChange = (nextStatus) => {
    if (nextStatus === item.status || busy) return;
    const label = STAGE_MAP[nextStatus]?.label ?? nextStatus;
    updateField({ status: nextStatus }, `Moved to ${label}`);
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!noteInput.trim() || noteBusy) return;
    setNoteBusy(true);
    try {
      await adminAddFeatureNote({
        id: item.id,
        existingNotes: notes,
        text: noteInput,
        adminUid,
        adminName
      });
      setNoteInput('');
      setNotesOpen(true);
    } catch (err) {
      alert(err?.message || 'Could not add note.');
    } finally {
      setNoteBusy(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    const cleanTitle = editTitle.trim().slice(0, 100);
    const cleanDesc = editDesc.trim().slice(0, 1000);
    if (!cleanTitle) return;
    await updateField({ title: cleanTitle, description: cleanDesc }, 'Edited title/details');
    setEditing(false);
  };

  return (
    <li
      className={`rounded-3xl bg-ink-850 ring-1 transition ${
        item.status === 'pending'
          ? 'ring-amber-400/35'
          : isAdminIdea
            ? 'ring-violet-400/25'
            : 'ring-white/10'
      } ${compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'}`}
    >
      {/* Top Badges & Actions */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {isAdminIdea ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-violet-200 ring-1 ring-violet-400/35">
                <Sparkles className="h-2.5 w-2.5" /> Admin Idea
              </span>
            ) : (
              <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200 ring-1 ring-amber-400/30">
                Player Request
              </span>
            )}
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${stage.cls}`}>
              {stage.label}
            </span>
            {item.priority === 'high' && (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ring-1 ${priority.cls}`}>
                High Priority
              </span>
            )}
            <span className="rounded-full bg-ink-800 px-2 py-0.5 text-[10px] font-bold text-zinc-300 ring-1 ring-white/10">
              {AREA_LABEL[item.area] ?? item.area ?? 'Other'}
            </span>
            {group && groupTone && (
              <button
                type="button"
                onClick={() => onSelectGroup?.(group.id)}
                title={`Filter by group: ${group.name}`}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black ring-1 transition hover:brightness-110 ${groupTone.cls}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${groupTone.dot}`} />
                {group.name}
              </button>
            )}
          </div>

          {editing ? (
            <form onSubmit={handleSaveEdit} className="space-y-2 pt-1">
              <input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value.slice(0, 100))}
                maxLength={100}
                className="w-full rounded-xl bg-ink-900 px-3 py-1.5 text-sm font-black text-white ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              />
              <textarea
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value.slice(0, 1000))}
                rows={3}
                maxLength={1000}
                className="w-full rounded-xl bg-ink-900 px-3 py-2 text-xs text-zinc-200 ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={busy || !editTitle.trim()}
                  className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-black text-ink-950 disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" /> Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setEditTitle(item.title || '');
                    setEditDesc(item.description || '');
                  }}
                  className="rounded-xl bg-ink-800 px-3 py-1.5 text-xs font-bold text-zinc-400 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              <h3 className="text-sm font-black leading-snug text-white">{item.title}</h3>
              {item.description && (
                <p className={`whitespace-pre-line text-xs leading-relaxed text-zinc-300 ${compact && !expanded ? 'line-clamp-3' : ''}`}>
                  {item.description}
                </p>
              )}
            </>
          )}

          {/* Author & Timestamps */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1">
              By{' '}
              {!isAdminIdea && item.uid ? (
                <button
                  type="button"
                  onClick={() => onSelectUid?.(item.uid)}
                  className="font-bold text-zinc-300 hover:text-amber-300"
                >
                  {item.username || 'Player'}
                </button>
              ) : (
                <span className="font-bold text-violet-300">{item.username || 'Admin'}</span>
              )}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" /> {fmtDateTime(item.createdMs)}
            </span>
            {item.statusUpdatedMs && item.createdMs && Math.abs(item.statusUpdatedMs - item.createdMs) > 60_000 && (
              <span className="text-zinc-500">· Stage {fmtDateTime(item.statusUpdatedMs)}</span>
            )}
            {item.targetDate && (
              <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300 ring-1 ring-sky-400/25">
                <Calendar className="h-3 w-3" /> Target: {fmtTargetDate(item.targetDate)}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {compact && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? 'Collapse details' : 'Expand controls & notes'}
              className="rounded-xl p-1.5 text-zinc-400 hover:bg-white/5 hover:text-white"
            >
              {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            aria-label="Edit item"
            title="Edit title & details"
            onClick={() => {
              setEditTitle(item.title || '');
              setEditDesc(item.description || '');
              setEditing((v) => !v);
              setExpanded(true);
            }}
            className="rounded-xl p-1.5 text-zinc-500 hover:bg-white/5 hover:text-zinc-200"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Delete feature request"
            title="Delete"
            onClick={() =>
              confirm(`Delete "${item.title}"?`) &&
              adminDeleteFeatureRequest(item.id, { title: item.title, adminUid }).catch((e) => alert(e.message))
            }
            className="rounded-xl p-1.5 text-zinc-500 hover:bg-white/5 hover:text-blood-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Compact Board Footer Summary */}
      {compact && !expanded && (
        <div className="flex items-center justify-between gap-2 border-t border-white/5 pt-2 text-[11px] text-zinc-400">
          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              setNotesOpen(true);
            }}
            className="inline-flex items-center gap-1 font-bold hover:text-white"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            {notes.length ? `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}` : 'Add note'}
          </button>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="font-bold text-amber-300 hover:underline"
          >
            Move / Plan
          </button>
        </div>
      )}

      {/* Full Planning Controls & Collaborative Notes */}
      {expanded && (
        <div className="space-y-3 border-t border-white/5 pt-3">
          {/* One-Click Stage Switcher */}
          <div className="flex flex-wrap items-center gap-1.5">
            {FEATURE_STAGES.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={busy}
                onClick={() => handleStageChange(s.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] font-black ring-1 transition ${
                  item.status === s.id
                    ? s.cls
                    : 'bg-ink-900 text-zinc-500 ring-white/10 hover:text-zinc-200'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
                {s.label}
              </button>
            ))}
          </div>

          {/* Group, Priority, and Target Date Timestamp Row */}
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="block px-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Group</span>
              <select
                value={item.groupId || ''}
                disabled={busy}
                onChange={(e) => {
                  const nextId = e.target.value || null;
                  const gName = nextId ? groupMap.get(nextId)?.name : 'None';
                  updateField({ groupId: nextId }, `Group → ${gName}`);
                }}
                className="w-full rounded-xl bg-ink-900 px-2.5 py-1.5 text-xs font-bold text-zinc-200 ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              >
                <option value="">No group</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block px-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Priority</span>
              <select
                value={item.priority || 'medium'}
                disabled={busy}
                onChange={(e) => updateField({ priority: e.target.value })}
                className="w-full rounded-xl bg-ink-900 px-2.5 py-1.5 text-xs font-bold text-zinc-200 ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              >
                {Object.entries(FEATURE_PRIORITIES).map(([k, p]) => (
                  <option key={k} value={k}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block px-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Target date
              </span>
              <div className="flex items-center gap-1">
                <input
                  type="date"
                  value={item.targetDate || ''}
                  disabled={busy}
                  onChange={(e) => updateField({ targetDate: e.target.value })}
                  className="min-w-0 flex-1 rounded-xl bg-ink-900 px-2.5 py-1.5 text-xs font-bold text-zinc-200 ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                />
                {item.targetDate && (
                  <button
                    type="button"
                    title="Clear target date"
                    onClick={() => updateField({ targetDate: '' })}
                    className="rounded-xl bg-ink-900 p-1.5 text-zinc-400 ring-1 ring-white/10 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </label>
          </div>

          {/* Collaborative Timestamped Admin Notes */}
          <div className="space-y-2 rounded-2xl bg-ink-900/75 p-3 ring-1 ring-white/[0.06]">
            <button
              type="button"
              onClick={() => setNotesOpen((v) => !v)}
              className="flex w-full items-center justify-between text-left text-[11px] font-black uppercase tracking-wider text-zinc-400 hover:text-zinc-200"
            >
              <span className="inline-flex items-center gap-1.5">
                <MessageSquarePlus className="h-3.5 w-3.5 text-amber-300" />
                Admin Notes ({notes.length})
              </span>
              {notesOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>

            {notesOpen && (
              <div className="space-y-2 pt-1">
                {notes.length > 0 ? (
                  <ul className="space-y-1.5">
                    {notes.map((n) => (
                      <li
                        key={n.id}
                        className="flex items-start justify-between gap-2 rounded-xl bg-ink-850/90 px-3 py-2 text-xs ring-1 ring-white/5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="whitespace-pre-line text-zinc-200">{n.text}</p>
                          <p className="mt-0.5 text-[10px] text-zinc-500">
                            <span className="font-bold text-zinc-400">{n.authorName || 'Admin'}</span> · {fmtDateTime(n.createdAtMs)}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label="Delete note"
                          onClick={() =>
                            adminDeleteFeatureNote({ id: item.id, existingNotes: notes, noteId: n.id, adminUid }).catch((e) =>
                              alert(e.message)
                            )
                          }
                          className="shrink-0 rounded-lg p-1 text-zinc-500 hover:text-blood-300"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-zinc-500">No admin notes yet. Add notes below — visible to all admins only.</p>
                )}

                <form onSubmit={handleAddNote} className="flex gap-2">
                  <input
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value.slice(0, 500))}
                    placeholder="Add a timestamped note for the admin team…"
                    className="min-w-0 flex-1 rounded-xl bg-ink-950 px-3 py-1.5 text-xs text-white ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                  />
                  <button
                    type="submit"
                    disabled={noteBusy || !noteInput.trim()}
                    className="shrink-0 rounded-xl bg-white px-3 py-1.5 text-xs font-black text-ink-950 transition hover:brightness-95 disabled:opacity-40"
                  >
                    {noteBusy ? 'Adding…' : 'Add'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

export default function FeatureRequestsTab({
  requests = [],
  groups = [],
  adminUid,
  adminName = 'Admin',
  onSelectUid
}) {
  const [stageFilter, setStageFilter] = useState('all'); // 'all' | stage id
  const [sourceFilter, setSourceFilter] = useState('all'); // 'all' | 'player' | 'admin'
  const [groupFilter, setGroupFilter] = useState('all'); // 'all' | 'ungrouped' | groupId
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'board' | 'grouped'
  const [search, setSearch] = useState('');

  // Admin Ideas Composer state
  const [showIdeaForm, setShowIdeaForm] = useState(false);
  const [ideaTitle, setIdeaTitle] = useState('');
  const [ideaDesc, setIdeaDesc] = useState('');
  const [ideaArea, setIdeaArea] = useState('other');
  const [ideaStatus, setIdeaStatus] = useState('possible');
  const [ideaGroupId, setIdeaGroupId] = useState('');
  const [ideaPriority, setIdeaPriority] = useState('medium');
  const [ideaTargetDate, setIdeaTargetDate] = useState('');
  const [ideaBusy, setIdeaBusy] = useState(false);

  // Groups Manager state
  const [showGroupsPanel, setShowGroupsPanel] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupColor, setNewGroupColor] = useState('amber');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [groupBusy, setGroupBusy] = useState(false);

  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const stageCounts = useMemo(() => {
    const map = { all: requests.length };
    for (const s of FEATURE_STAGES) map[s.id] = 0;
    for (const r of requests) {
      if (map[r.status] !== undefined) map[r.status]++;
    }
    return map;
  }, [requests]);

  const sourceCounts = useMemo(() => {
    let player = 0;
    let admin = 0;
    for (const r of requests) {
      if (r.origin === 'admin') admin++;
      else player++;
    }
    return { all: requests.length, player, admin };
  }, [requests]);

  const groupCounts = useMemo(() => {
    const map = new Map();
    let ungrouped = 0;
    for (const r of requests) {
      if (r.groupId && groupMap.has(r.groupId)) {
        map.set(r.groupId, (map.get(r.groupId) ?? 0) + 1);
      } else {
        ungrouped++;
      }
    }
    return { byId: map, ungrouped };
  }, [requests, groupMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (viewMode !== 'board' && stageFilter !== 'all' && r.status !== stageFilter) return false;
      if (sourceFilter === 'player' && r.origin === 'admin') return false;
      if (sourceFilter === 'admin' && r.origin !== 'admin') return false;
      if (groupFilter === 'ungrouped' && r.groupId && groupMap.has(r.groupId)) return false;
      if (groupFilter !== 'all' && groupFilter !== 'ungrouped' && r.groupId !== groupFilter) return false;
      if (q) {
        const gName = r.groupId ? (groupMap.get(r.groupId)?.name ?? '') : '';
        const notesText = (r.notes ?? []).map((n) => n.text).join(' ');
        const hay = `${r.title || ''} ${r.description || ''} ${r.username || ''} ${AREA_LABEL[r.area] || ''} ${gName} ${notesText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, viewMode, stageFilter, sourceFilter, groupFilter, search, groupMap]);

  const handleCreateIdea = async (e) => {
    e.preventDefault();
    if (!ideaTitle.trim() || ideaBusy) return;
    setIdeaBusy(true);
    try {
      await adminCreateFeatureIdea({
        title: ideaTitle,
        description: ideaDesc,
        area: ideaArea,
        status: ideaStatus,
        groupId: ideaGroupId || null,
        priority: ideaPriority,
        targetDate: ideaTargetDate,
        adminUid,
        adminName
      });
      setIdeaTitle('');
      setIdeaDesc('');
      setIdeaTargetDate('');
      setShowIdeaForm(false);
    } catch (err) {
      alert(err?.message || 'Failed to add idea.');
    } finally {
      setIdeaBusy(false);
    }
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!newGroupName.trim() || groupBusy) return;
    setGroupBusy(true);
    try {
      await adminCreateFeatureGroup({
        name: newGroupName,
        color: newGroupColor,
        description: newGroupDesc,
        adminUid,
        adminName
      });
      setNewGroupName('');
      setNewGroupDesc('');
    } catch (err) {
      alert(err?.message || 'Could not create group.');
    } finally {
      setGroupBusy(false);
    }
  };

  const handleDeleteGroup = async (g) => {
    const assigned = requests.filter((r) => r.groupId === g.id);
    const msg = assigned.length
      ? `Delete group "${g.name}"? Its ${assigned.length} assigned ${assigned.length === 1 ? 'item' : 'items'} will become ungrouped.`
      : `Delete group "${g.name}"?`;
    if (!confirm(msg)) return;
    try {
      await adminDeleteFeatureGroup(g.id, assigned);
      if (groupFilter === g.id) setGroupFilter('all');
    } catch (err) {
      alert(err?.message || 'Could not delete group.');
    }
  };

  const boardStages = FEATURE_STAGES.filter((s) => s.id !== 'archived');

  return (
    <div className="space-y-4">
      {/* Shared Admin Planning Banner & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-gradient-to-r from-violet-500/12 via-ink-850 to-amber-400/10 p-4 ring-1 ring-white/10">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-black text-white">
            <Sparkles className="h-4 w-4 text-violet-300" /> Shared Admin Planning Zone
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">
            All admins see the exact same live board, groups, timestamps, and notes. Players never see categories or internal notes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGroupsPanel((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold ring-1 transition ${
              showGroupsPanel
                ? 'bg-white text-ink-950 ring-white'
                : 'bg-ink-900 text-zinc-200 ring-white/10 hover:bg-ink-800'
            }`}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Groups ({groups.length})
          </button>
          <button
            type="button"
            onClick={() => setShowIdeaForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-500 to-blood-500 px-3.5 py-2 text-xs font-black text-white shadow-md shadow-violet-600/20 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            Add Admin Idea
          </button>
        </div>
      </div>

      {/* Dedicated Admin Ideas Composer */}
      {showIdeaForm && (
        <form
          onSubmit={handleCreateIdea}
          className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-2 ring-violet-400/35 animate-fade-in"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-black text-violet-200">
              <Sparkles className="h-4 w-4 text-violet-300" /> New Admin Idea
            </h3>
            <button
              type="button"
              onClick={() => setShowIdeaForm(false)}
              className="rounded-lg p-1 text-zinc-400 hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <input
              value={ideaTitle}
              onChange={(e) => setIdeaTitle(e.target.value.slice(0, 100))}
              placeholder="Idea title (e.g. Tournament Swiss Pairings)"
              maxLength={100}
              className="rounded-xl bg-ink-900 px-3.5 py-2.5 text-sm font-bold text-white ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-400/70"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={ideaStatus}
                onChange={(e) => setIdeaStatus(e.target.value)}
                className="rounded-xl bg-ink-900 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10"
              >
                {FEATURE_STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    Stage: {s.label}
                  </option>
                ))}
              </select>
              <select
                value={ideaArea}
                onChange={(e) => setIdeaArea(e.target.value)}
                className="rounded-xl bg-ink-900 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10"
              >
                {FEATURE_AREAS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <textarea
            value={ideaDesc}
            onChange={(e) => setIdeaDesc(e.target.value.slice(0, 1000))}
            rows={3}
            maxLength={1000}
            placeholder="Outline the idea, goals, or implementation thoughts for the admin team…"
            className="w-full rounded-xl bg-ink-900 px-3.5 py-2.5 text-xs text-zinc-200 ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-400/70"
          />

          <div className="grid gap-2 sm:grid-cols-4">
            <select
              value={ideaGroupId}
              onChange={(e) => setIdeaGroupId(e.target.value)}
              className="rounded-xl bg-ink-900 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10"
            >
              <option value="">No group</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  Group: {g.name}
                </option>
              ))}
            </select>

            <select
              value={ideaPriority}
              onChange={(e) => setIdeaPriority(e.target.value)}
              className="rounded-xl bg-ink-900 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10"
            >
              {Object.entries(FEATURE_PRIORITIES).map(([k, p]) => (
                <option key={k} value={k}>
                  Priority: {p.label}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={ideaTargetDate}
              onChange={(e) => setIdeaTargetDate(e.target.value)}
              title="Optional target date"
              className="rounded-xl bg-ink-900 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10"
            />

            <button
              type="submit"
              disabled={ideaBusy || !ideaTitle.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-black text-ink-950 transition hover:brightness-95 disabled:opacity-40"
            >
              <Check className="h-4 w-4" /> {ideaBusy ? 'Saving…' : 'Save Idea'}
            </button>
          </div>
        </form>
      )}

      {/* Shared Groups Manager */}
      {showGroupsPanel && (
        <section className="space-y-3 rounded-3xl bg-ink-850 p-4 ring-1 ring-white/10 animate-fade-in">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-black text-white">
                <Layers className="h-4 w-4 text-amber-300" /> Feature Groups
              </h3>
              <p className="text-[11px] text-zinc-400">
                Bundle related player requests and admin ideas together (e.g. “Scanner v2”, “Next Release”, “LGS Mode”).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowGroupsPanel(false)}
              className="rounded-lg p-1 text-zinc-400 hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleCreateGroup} className="grid gap-2 md:grid-cols-12">
            <input
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value.slice(0, 50))}
              placeholder="New group name (e.g. Scanner Upgrades)"
              maxLength={50}
              className="rounded-xl bg-ink-900 px-3 py-2 text-xs font-bold text-white ring-1 ring-white/10 placeholder:text-zinc-500 md:col-span-4"
            />
            <input
              value={newGroupDesc}
              onChange={(e) => setNewGroupDesc(e.target.value.slice(0, 200))}
              placeholder="Optional short note…"
              maxLength={200}
              className="rounded-xl bg-ink-900 px-3 py-2 text-xs text-zinc-200 ring-1 ring-white/10 placeholder:text-zinc-500 md:col-span-4"
            />
            <div className="flex items-center gap-1.5 md:col-span-2">
              {GROUP_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={c.label}
                  onClick={() => setNewGroupColor(c.id)}
                  className={`grid h-7 w-7 place-items-center rounded-lg ring-1 transition ${
                    newGroupColor === c.id ? 'bg-white/15 ring-white scale-105' : 'bg-ink-900 ring-white/10 opacity-60 hover:opacity-100'
                  }`}
                >
                  <span className={`h-3 w-3 rounded-full ${c.dot}`} />
                </button>
              ))}
            </div>
            <button
              type="submit"
              disabled={groupBusy || !newGroupName.trim()}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-white px-3 py-2 text-xs font-black text-ink-950 disabled:opacity-40 md:col-span-2"
            >
              <Plus className="h-3.5 w-3.5" /> {groupBusy ? 'Adding…' : 'Create'}
            </button>
          </form>

          {groups.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {groups.map((g) => {
                const tone = GROUP_COLOR_MAP[g.color] ?? GROUP_COLOR_MAP.amber;
                const count = groupCounts.byId.get(g.id) ?? 0;
                return (
                  <div
                    key={g.id}
                    className={`inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-bold ring-1 ${tone.cls}`}
                  >
                    <button
                      type="button"
                      onClick={() => setGroupFilter((cur) => (cur === g.id ? 'all' : g.id))}
                      className="inline-flex items-center gap-1.5"
                    >
                      <span className={`h-2 w-2 rounded-full ${tone.dot}`} />
                      <span>{g.name}</span>
                      <span className="opacity-70">({count})</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete group ${g.name}`}
                      onClick={() => handleDeleteGroup(g)}
                      className="rounded p-0.5 opacity-60 hover:opacity-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Stage Pipeline Bar */}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <button
          type="button"
          onClick={() => {
            setStageFilter('all');
            if (viewMode === 'board') setViewMode('list');
          }}
          className={`rounded-2xl p-3 text-left ring-1 transition ${
            stageFilter === 'all' && viewMode !== 'board'
              ? 'bg-white text-ink-950 ring-white'
              : 'bg-ink-850 text-zinc-200 ring-white/10 hover:bg-ink-800'
          }`}
        >
          <p className="text-[10px] font-black uppercase tracking-wider opacity-70">All</p>
          <p className="mt-0.5 text-xl font-black tabular-nums">{stageCounts.all}</p>
        </button>

        {FEATURE_STAGES.map((s) => {
          const active = stageFilter === s.id && viewMode !== 'board';
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setStageFilter(s.id);
                if (viewMode === 'board') setViewMode('list');
              }}
              className={`rounded-2xl p-3 text-left ring-1 transition ${
                active
                  ? 'bg-white text-ink-950 ring-white'
                  : 'bg-ink-850 text-zinc-200 ring-white/10 hover:bg-ink-800'
              }`}
            >
              <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider opacity-75">
                <span className={`h-2 w-2 rounded-full ${s.dot}`} />
                <span className="truncate">{s.label}</span>
              </p>
              <p className="mt-0.5 text-xl font-black tabular-nums">{stageCounts[s.id] ?? 0}</p>
            </button>
          );
        })}
      </div>

      {/* Search, Source Filter, Group Filter & View Switcher */}
      <div className="space-y-2.5 rounded-3xl bg-ink-850 p-3.5 ring-1 ring-white/10">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ideas, requests, submitters, groups, or notes…"
              className="w-full rounded-xl bg-ink-900 py-2 pl-10 pr-3 text-xs text-white ring-1 ring-white/10 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
            />
          </div>

          {/* Source Filter */}
          <div className="flex rounded-xl bg-ink-900 p-1 ring-1 ring-white/10">
            {[
              ['all', `All (${sourceCounts.all})`],
              ['player', `Players (${sourceCounts.player})`],
              ['admin', `Admin Ideas (${sourceCounts.admin})`]
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSourceFilter(id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-black transition ${
                  sourceFilter === id ? 'bg-white text-ink-950' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* View Mode Switcher */}
          <div className="flex rounded-xl bg-ink-900 p-1 ring-1 ring-white/10">
            {[
              ['list', 'List', List],
              ['board', 'Board', LayoutGrid],
              ['grouped', 'By Group', FolderKanban]
            ].map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-black transition ${
                  viewMode === id ? 'bg-white text-ink-950' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>

        {/* Group Filter Chips */}
        {groups.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/5 pt-2">
            <span className="mr-1 text-[10px] font-black uppercase tracking-wider text-zinc-500">Groups:</span>
            <button
              type="button"
              onClick={() => setGroupFilter('all')}
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 transition ${
                groupFilter === 'all' ? 'bg-white text-ink-950 ring-white' : 'bg-ink-900 text-zinc-400 ring-white/10 hover:text-zinc-200'
              }`}
            >
              All
            </button>
            {groups.map((g) => {
              const tone = GROUP_COLOR_MAP[g.color] ?? GROUP_COLOR_MAP.amber;
              const active = groupFilter === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroupFilter((cur) => (cur === g.id ? 'all' : g.id))}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 transition ${
                    active ? 'bg-white text-ink-950 ring-white' : tone.cls
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-ink-950' : tone.dot}`} />
                  {g.name} ({groupCounts.byId.get(g.id) ?? 0})
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setGroupFilter((cur) => (cur === 'ungrouped' ? 'all' : 'ungrouped'))}
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 transition ${
                groupFilter === 'ungrouped'
                  ? 'bg-white text-ink-950 ring-white'
                  : 'bg-ink-900 text-zinc-400 ring-white/10 hover:text-zinc-200'
              }`}
            >
              Ungrouped ({groupCounts.ungrouped})
            </button>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      {viewMode === 'board' ? (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {boardStages.map((col) => {
            const colItems = filtered.filter((r) => r.status === col.id);
            return (
              <section
                key={col.id}
                className={`flex w-80 shrink-0 flex-col gap-2.5 rounded-3xl border bg-ink-900/70 p-3 ${col.colBg}`}
              >
                <div className="flex items-center justify-between px-1">
                  <h3 className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-zinc-200">
                    <span className={`h-2.5 w-2.5 rounded-full ${col.dot}`} />
                    {col.label}
                  </h3>
                  <span className="rounded-full bg-ink-800 px-2 py-0.5 text-[11px] font-black tabular-nums text-zinc-300 ring-1 ring-white/10">
                    {colItems.length}
                  </span>
                </div>
                {colItems.length ? (
                  <ul className="space-y-2.5">
                    {colItems.map((item) => (
                      <FeatureCard
                        key={item.id}
                        item={item}
                        groups={groups}
                        groupMap={groupMap}
                        adminUid={adminUid}
                        adminName={adminName}
                        compact
                        onSelectUid={onSelectUid}
                        onSelectGroup={(gid) => setGroupFilter(gid)}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-2xl bg-ink-950/50 px-3 py-6 text-center text-xs text-zinc-500">
                    Nothing in {col.label.toLowerCase()}.
                  </p>
                )}
              </section>
            );
          })}
        </div>
      ) : viewMode === 'grouped' ? (
        <div className="space-y-5">
          {groups.map((g) => {
            const items = filtered.filter((r) => r.groupId === g.id);
            if (!items.length && groupFilter !== g.id) return null;
            const tone = GROUP_COLOR_MAP[g.color] ?? GROUP_COLOR_MAP.amber;
            return (
              <section key={g.id} className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ring-1 ${tone.cls}`}>
                      <span className={`h-2 w-2 rounded-full ${tone.dot}`} />
                      {g.name}
                    </span>
                    <span className="text-xs font-bold text-zinc-500">
                      {items.length} {items.length === 1 ? 'item' : 'items'}
                    </span>
                    {g.description && <span className="text-xs text-zinc-400">· {g.description}</span>}
                  </div>
                </div>
                {items.length ? (
                  <ul className="space-y-2.5">
                    {items.map((item) => (
                      <FeatureCard
                        key={item.id}
                        item={item}
                        groups={groups}
                        groupMap={groupMap}
                        adminUid={adminUid}
                        adminName={adminName}
                        onSelectUid={onSelectUid}
                        onSelectGroup={(gid) => setGroupFilter(gid)}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-2xl bg-ink-850/60 p-4 text-xs text-zinc-500 ring-1 ring-white/5">
                    No matching items in this group.
                  </p>
                )}
              </section>
            );
          })}

          {(() => {
            const ungroupedItems = filtered.filter((r) => !r.groupId || !groupMap.has(r.groupId));
            if (!ungroupedItems.length) return null;
            return (
              <section className="space-y-2.5">
                <div className="flex items-center gap-2 px-1">
                  <span className="rounded-full bg-ink-800 px-3 py-1 text-xs font-black text-zinc-300 ring-1 ring-white/10">
                    Ungrouped
                  </span>
                  <span className="text-xs font-bold text-zinc-500">
                    {ungroupedItems.length} {ungroupedItems.length === 1 ? 'item' : 'items'}
                  </span>
                </div>
                <ul className="space-y-2.5">
                  {ungroupedItems.map((item) => (
                    <FeatureCard
                      key={item.id}
                      item={item}
                      groups={groups}
                      groupMap={groupMap}
                      adminUid={adminUid}
                      adminName={adminName}
                      onSelectUid={onSelectUid}
                      onSelectGroup={(gid) => setGroupFilter(gid)}
                    />
                  ))}
                </ul>
              </section>
            );
          })()}

          {!filtered.length && (
            <div className="rounded-3xl bg-ink-850 p-10 text-center ring-1 ring-white/10">
              <Lightbulb className="mx-auto h-7 w-7 text-zinc-600" />
              <p className="mt-2 text-sm font-bold text-zinc-300">No feature requests match these filters</p>
              <p className="mt-1 text-xs text-zinc-500">Try clearing your filters or add an Admin Idea above.</p>
            </div>
          )}
        </div>
      ) : filtered.length ? (
        <ul className="space-y-3">
          {filtered.map((item) => (
            <FeatureCard
              key={item.id}
              item={item}
              groups={groups}
              groupMap={groupMap}
              adminUid={adminUid}
              adminName={adminName}
              onSelectUid={onSelectUid}
              onSelectGroup={(gid) => setGroupFilter(gid)}
            />
          ))}
        </ul>
      ) : (
        <div className="rounded-3xl bg-ink-850 p-10 text-center ring-1 ring-white/10">
          <Lightbulb className="mx-auto h-7 w-7 text-zinc-600" />
          <p className="mt-2 text-sm font-bold text-zinc-300">
            {requests.length ? 'No items match your filters' : 'No feature requests yet'}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Player ideas submitted from Account → Request a feature appear here in Pending, or click “Add Admin Idea” to start planning.
          </p>
        </div>
      )}
    </div>
  );
}
