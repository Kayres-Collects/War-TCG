import { useEffect, useState } from 'react';
import {
  Archive,
  Check,
  DollarSign,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  X
} from 'lucide-react';
import { useBackClose } from '../hooks/useBackClose';
import { PRICE_MODES, useSettings } from '../lib/settings';
import { getThemeLogoSrc, useTheme } from '../lib/themes';

const SETTING_GROUPS = [
  {
    label: 'General',
    items: [
      {
        id: 'prices',
        label: 'Prices',
        hint: 'Market vs. Current Low',
        description: 'Choose whether cards in the database and your inventory display TCGplayer Market or Current Low out of the gate.',
        icon: DollarSign
      },
      {
        id: 'appearance',
        label: 'Appearance',
        hint: 'Themes & custom logos',
        description: 'Switch the app color scheme, glows, and matching compass logo on this device.',
        icon: Palette
      }
    ]
  }
];

const ALL_ITEMS = SETTING_GROUPS.flatMap((g) => g.items);

function PriceModeSwitch({ value, onChange, ariaLabel }) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="grid grid-cols-2 gap-1.5 rounded-2xl bg-ink-950/80 p-1.5 ring-1 ring-white/10"
    >
      {PRICE_MODES.map((m) => {
        const active = value === m.id;
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(m.id)}
            className={`rounded-xl px-4 py-2.5 text-sm font-black transition active:scale-[0.98] ${
              active
                ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white shadow-lg shadow-blood-600/30 ring-1 ring-white/15'
                : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
            }`}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}

function PricesSection() {
  const { dbPriceMode, inventoryPriceMode, updateSettings } = useSettings();

  return (
    <div className="space-y-4">
      {/* Card Database Pricing */}
      <section className="rounded-3xl bg-ink-850/95 p-5 ring-1 ring-white/10 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-blood-500/15 text-blood-300 ring-1 ring-blood-500/30">
              <Search className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-black tracking-tight text-white">Card Database</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                Sets the small price badge in the top-right corner of every card in the database, plus deck cost totals.
              </p>
            </div>
          </div>

          {/* Mini card badge preview */}
          <div className="hidden sm:flex shrink-0 flex-col items-end gap-1 rounded-2xl bg-ink-900/90 px-3 py-2 ring-1 ring-white/10">
            <span className="rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-black text-emerald-300 tabular-nums ring-1 ring-white/10">
              {dbPriceMode === 'market' ? '$24.50' : '$19.00'}
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              {dbPriceMode === 'market' ? 'Market badge' : 'Low badge'}
            </span>
          </div>
        </div>

        <PriceModeSwitch
          value={dbPriceMode}
          onChange={(dbPriceMode) => updateSettings({ dbPriceMode })}
          ariaLabel="Card Database price display"
        />
      </section>

      {/* Inventory Pricing */}
      <section className="rounded-3xl bg-ink-850/95 p-5 ring-1 ring-white/10 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
              <Archive className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-black tracking-tight text-white">Inventory</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                Sets your overall collection value, location totals, sort-by-value order, and the small price shown on each inventory card.
              </p>
            </div>
          </div>

          {/* Mini inventory stat preview */}
          <div className="hidden sm:flex shrink-0 flex-col items-end rounded-2xl bg-ink-900/90 px-3 py-2 ring-1 ring-white/10">
            <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-zinc-500">
              {inventoryPriceMode === 'market' ? 'Value · Market' : 'Value · Low'}
            </span>
            <span className="text-sm font-black text-white tabular-nums">
              {inventoryPriceMode === 'market' ? '$1,420.00' : '$1,185.00'}
            </span>
          </div>
        </div>

        <PriceModeSwitch
          value={inventoryPriceMode}
          onChange={(inventoryPriceMode) => updateSettings({ inventoryPriceMode })}
          ariaLabel="Inventory price display"
        />
      </section>

      <p className="px-1 text-xs text-zinc-500">
        Changes save automatically on this device and update immediately across the app. Graded slabs with a custom value still keep their custom price.
      </p>
    </div>
  );
}

function AppearanceSection() {
  const { themeId, theme, logoSrc, themes, setTheme } = useTheme();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 rounded-3xl bg-ink-850/95 p-4 ring-1 ring-blood-500/35">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={logoSrc}
            alt=""
            width={44}
            height={44}
            className="h-11 w-11 shrink-0 object-contain drop-shadow-[0_4px_12px_color-mix(in_srgb,var(--color-blood-500)_55%,transparent)]"
          />
          <div className="min-w-0">
            <p className="truncate text-base font-black text-white">{theme.name}</p>
            <p className="truncate text-xs font-semibold text-blood-300">{theme.subtitle}</p>
          </div>
        </div>
        <span className="shrink-0 rounded-xl bg-gradient-to-b from-blood-500 to-blood-600 px-3.5 py-1.5 text-xs font-black text-white shadow-md shadow-blood-600/35 ring-1 ring-white/15">
          Active
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {themes.map((t) => {
          const active = t.id === themeId;
          const thumb = getThemeLogoSrc(t, { allowTestOverride: false });
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTheme(t.id)}
              aria-pressed={active}
              className={`group relative flex flex-col gap-2.5 rounded-2xl p-3.5 text-left ring-1 transition duration-200 active:scale-[0.98] ${
                active
                  ? 'bg-blood-500/12 ring-2 ring-blood-400 shadow-lg shadow-blood-600/20'
                  : 'bg-ink-850/95 ring-white/10 hover:bg-ink-800 hover:ring-white/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <img
                    src={thumb}
                    alt=""
                    width={36}
                    height={36}
                    className="h-9 w-9 shrink-0 object-contain"
                    style={{ filter: `drop-shadow(0 3px 10px ${t.swatches[1]}66)` }}
                  />
                  <div className="flex items-center -space-x-1.5">
                    {t.swatches.map((hex, i) => (
                      <span
                        key={i}
                        className="h-4 w-4 rounded-full ring-2 ring-ink-900 shadow-sm"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
                {active && (
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-blood-500 text-white shadow">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <p className="truncate text-sm font-black text-white">{t.name}</p>
                <p className="truncate text-[11px] text-zinc-400">{t.subtitle}</p>
              </div>

              <div
                className="flex items-center justify-between rounded-xl px-2.5 py-1.5 ring-1 ring-white/10"
                style={{ backgroundColor: t.surface }}
              >
                <span className="h-2 w-10 rounded-full bg-white/15" />
                <span
                  className="h-2.5 w-6 rounded-full"
                  style={{ background: `linear-gradient(90deg, ${t.swatches[0]}, ${t.swatches[1]})` }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function SettingsScreen({ initialCategory = 'prices', onClose }) {
  useBackClose(onClose);
  const [activeCategory, setActiveCategory] = useState(initialCategory);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const { dbPriceMode, inventoryPriceMode } = useSettings();
  const { theme } = useTheme();

  const activeMeta = ALL_ITEMS.find((item) => item.id === activeCategory) ?? ALL_ITEMS[0];

  // Keyboard shortcuts: Escape closes drawer (or screen), Cmd/Ctrl+B or '[' slides the sidebar in/out.
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (!inInput && e.key === '[') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (e.key === 'Escape') {
        if (sidebarOpen && window.innerWidth < 1024) {
          setSidebarOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen, onClose]);

  const selectCategory = (id) => {
    setActiveCategory(id);
    if (window.innerWidth < 1024) setSidebarOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Mobile Drawer Header */}
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3.5 pt-[max(0.875rem,env(safe-area-inset-top))] lg:hidden">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-blood-500/20 text-blood-400 ring-1 ring-blood-500/35">
            <Settings className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-black tracking-tight text-white">Settings</p>
            <p className="text-[10px] font-semibold text-zinc-500">Categories</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close categories panel"
          className="grid h-8 w-8 place-items-center rounded-xl text-zinc-400 hover:bg-white/5 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Category List */}
      <nav aria-label="Settings categories" className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 py-4">
        {SETTING_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-2.5 pb-1 text-[10px] font-black uppercase tracking-[0.16em] text-zinc-500">
              {group.label}
            </p>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeCategory === item.id;
                const badge =
                  item.id === 'prices'
                    ? `${dbPriceMode === 'market' ? 'Mkt' : 'Low'}/${inventoryPriceMode === 'market' ? 'Mkt' : 'Low'}`
                    : item.id === 'appearance'
                      ? theme.name.split(' ')[0]
                      : null;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => selectCategory(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`group relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition duration-150 ${
                        active
                          ? 'bg-white/[0.08] text-white shadow-sm ring-1 ring-white/10'
                          : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-blood-500"
                        />
                      )}
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg transition ${
                          active
                            ? 'bg-blood-500/20 text-blood-300 ring-1 ring-blood-500/35'
                            : 'bg-ink-900/90 text-zinc-400 ring-1 ring-white/[0.06] group-hover:text-zinc-200'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-bold leading-tight">{item.label}</span>
                        <span className="mt-0.5 block truncate text-[11px] font-medium text-zinc-500">
                          {item.hint}
                        </span>
                      </span>
                      {badge && (
                        <span className="shrink-0 rounded-full bg-ink-900/90 px-2 py-0.5 text-[10px] font-bold text-zinc-400 ring-1 ring-white/10">
                          {badge}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer hint */}
      <div className="border-t border-white/[0.06] px-4 py-3 text-[11px] text-zinc-500">
        <div className="flex items-center justify-between gap-2">
          <span>Saved on this device</span>
          <kbd className="hidden rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 ring-1 ring-white/10 lg:inline">
            [
          </kbd>
        </div>
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-label="General Settings"
      className="fixed inset-0 z-50 flex flex-col bg-ink-950 text-zinc-100 animate-fade-in"
    >
      {/* ---- Sticky Top Header ---- */}
      <header className="glass shrink-0 border-b border-white/[0.07] pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center justify-between gap-3 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label={sidebarOpen ? 'Hide categories panel' : 'Show categories panel'}
              aria-expanded={sidebarOpen}
              title={sidebarOpen ? 'Hide categories ([ or ⌘B)' : 'Show categories ([ or ⌘B)'}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink-900 text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-800 hover:text-white active:scale-95"
            >
              {sidebarOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
            </button>

            <div className="flex min-w-0 items-center gap-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-blood-500 to-blood-700 text-white shadow-md shadow-blood-600/30">
                <Settings className="h-4 w-4" />
              </span>
              <span className="truncate text-sm font-black tracking-tight text-white">Settings</span>
              <span className="text-zinc-700">/</span>
              <span className="truncate text-sm font-bold text-blood-300">{activeMeta.label}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink-900 px-3.5 text-xs font-black text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-800 hover:text-white active:scale-95"
          >
            <span>Done</span>
            <X className="h-4 w-4 text-zinc-400" />
          </button>
        </div>
      </header>

      {/* ---- Mobile/Tablet Slide-Over Backdrop ---- */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] lg:hidden animate-fade-in"
        />
      )}

      {/* ---- Body: Slide-In/Out Left Categories + Main Settings Editor ---- */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Mobile/Tablet Slide-Over Drawer */}
        <aside
          aria-label="Settings navigation"
          className={`fixed inset-y-0 left-0 z-50 w-72 border-r border-white/[0.07] bg-ink-950 shadow-2xl shadow-black/80 transition-transform duration-200 ease-out lg:hidden ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {sidebarContent}
        </aside>

        {/* Desktop Collapsible Slide-In/Out Side Panel */}
        <aside
          aria-label="Settings navigation"
          className={`hidden shrink-0 border-r border-white/[0.07] bg-ink-950/95 transition-[width,opacity] duration-200 ease-out lg:block ${
            sidebarOpen ? 'w-72 opacity-100' : 'w-0 overflow-hidden border-r-0 opacity-0'
          }`}
        >
          <div className="h-full w-72">{sidebarContent}</div>
        </aside>

        {/* Main Settings Workspace */}
        <main className="min-w-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-8">
            <div className="border-b border-white/[0.06] pb-4">
              <div className="flex items-center justify-between gap-3">
                <h1 className="text-2xl font-black tracking-tight text-white lg:text-[26px]">
                  {activeMeta.label}
                </h1>
                {!sidebarOpen && (
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-ink-850 px-3 py-1.5 text-xs font-bold text-zinc-300 ring-1 ring-white/10 transition hover:bg-ink-800 hover:text-white active:scale-95"
                  >
                    <PanelLeftOpen className="h-3.5 w-3.5 text-blood-400" />
                    Categories
                  </button>
                )}
              </div>
              {activeMeta.description && (
                <p className="mt-1 text-sm text-zinc-400">{activeMeta.description}</p>
              )}
            </div>

            {activeCategory === 'prices' && <PricesSection />}
            {activeCategory === 'appearance' && <AppearanceSection />}
          </div>
        </main>
      </div>
    </div>
  );
}
