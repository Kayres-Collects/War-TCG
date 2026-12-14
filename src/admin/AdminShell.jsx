import { useEffect } from 'react';
import {
  ArrowUpRight,
  Award,
  Bug,
  ChevronRight,
  Flag,
  Lightbulb,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  ScanLine,
  Shield,
  Store,
  X
} from 'lucide-react';
import { availableSheetsFrom } from '../lib/shop';

export default function AdminShell({
  user,
  groups,
  activeTab,
  activeMeta,
  breadcrumbExtra,
  onSelectTab,
  sidebarOpen,
  onToggleSidebar,
  onCloseSidebar,
  onSignOut,
  shop,
  attention,
  children
}) {
  const {
    pendingClaimCount = 0,
    pendingFeatureCount = 0,
    pendingProxyCount = 0,
    openPriceReportCount = 0,
    openScanMistakeCount = 0,
    openBugCount = 0,
    openFlagCount = 0
  } = attention || {};
  const totalAttention =
    pendingClaimCount +
    pendingFeatureCount +
    pendingProxyCount +
    openPriceReportCount +
    openScanMistakeCount +
    openBugCount +
    openFlagCount;
  const availSheets = availableSheetsFrom(shop);
  const shopPaused = Boolean(shop?.ordersClosed);

  useEffect(() => {
    const prev = document.title;
    document.title = totalAttention > 0 ? `(${totalAttention}) War TCG Admin` : 'War TCG Admin';
    return () => {
      document.title = prev;
    };
  }, [totalAttention]);

  // Desktop power-user shortcuts: Cmd/Ctrl+B or '[' toggles sidebar; Escape closes mobile drawer.
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        onToggleSidebar();
      } else if (!inInput && e.key === '[') {
        e.preventDefault();
        onToggleSidebar();
      } else if (e.key === 'Escape' && sidebarOpen && window.innerWidth < 1024) {
        onCloseSidebar();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onToggleSidebar, onCloseSidebar, sidebarOpen]);

  const handleNavClick = (id) => {
    onSelectTab(id);
    if (window.innerWidth < 1024) onCloseSidebar();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Sidebar Brand Header (visible in mobile drawer; compact label on desktop) */}
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3.5 lg:hidden">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-blood-500/20 text-blood-400 ring-1 ring-blood-500/35">
            <Shield className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-black tracking-tight text-white">War TCG Admin</p>
            <p className="max-w-44 truncate text-[10px] text-zinc-500">{user?.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseSidebar}
          aria-label="Close navigation"
          className="grid h-8 w-8 place-items-center rounded-xl text-zinc-400 hover:bg-white/5 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Grouped Navigation Sections */}
      <nav aria-label="Admin sections" className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 py-4">
        {groups.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-2.5 pb-1 text-[10px] font-black uppercase tracking-[0.16em] text-zinc-500">
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`group relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition duration-150 ${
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
                        {item.hint && (
                          <span className="mt-0.5 block truncate text-[11px] font-medium text-zinc-500">
                            {item.hint}
                          </span>
                        )}
                      </span>
                      {item.badge > 0 ? (
                        <span className="shrink-0 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black leading-none text-ink-950 tabular-nums">
                          {item.badge}
                        </span>
                      ) : item.dot ? (
                        <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black text-emerald-300 ring-1 ring-emerald-500/30">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                          Live
                        </span>
                      ) : item.meta != null ? (
                        <span className="shrink-0 text-[11px] font-bold tabular-nums text-zinc-500">
                          {item.meta}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Bottom Live Shop Health + Account Footer */}
      <div className="space-y-2.5 border-t border-white/[0.06] p-3">
        <button
          type="button"
          onClick={() => handleNavClick('shop')}
          className="flex w-full items-center justify-between gap-2 rounded-2xl bg-ink-900/90 px-3 py-2.5 text-left ring-1 ring-white/[0.08] transition hover:bg-ink-800/90"
        >
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.14em] text-zinc-500">Proxy Shop</p>
            <p
              className={`mt-0.5 flex items-center gap-1.5 truncate text-xs font-bold ${
                shopPaused ? 'text-amber-300' : availSheets > 0 ? 'text-emerald-300' : 'text-blood-300'
              }`}
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  shopPaused ? 'bg-amber-400' : availSheets > 0 ? 'bg-emerald-400' : 'bg-blood-400'
                }`}
              />
              {shopPaused
                ? 'Orders paused'
                : availSheets > 0
                  ? `${availSheets} ${availSheets === 1 ? 'sheet' : 'sheets'} in stock`
                  : 'Out of stock'}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
        </button>

        <div className="flex items-center justify-between px-1 text-[11px] text-zinc-500">
          <span className="truncate">{user?.email}</span>
          <kbd className="hidden rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 ring-1 ring-white/10 lg:inline">
            [
          </kbd>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-ink-950 text-zinc-100">
      {/* ---- Sticky Top Command Bar ---- */}
      <header className="sticky top-0 z-30 h-16 border-b border-white/[0.07] bg-ink-950/90 backdrop-blur-md">
        <div className="flex h-full items-center justify-between gap-3 px-3 sm:px-5">
          {/* Top-Left: Menu Toggle + Brand + Breadcrumb */}
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label={sidebarOpen ? 'Hide navigation panel' : 'Open navigation panel'}
              aria-expanded={sidebarOpen}
              title={sidebarOpen ? 'Hide side panel ([ or ⌘B)' : 'Open side panel ([ or ⌘B)'}
              className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink-900 text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-800 hover:text-white active:scale-95"
            >
              {sidebarOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
              {!sidebarOpen && totalAttention > 0 && (
                <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-1 text-[10px] font-black leading-none text-ink-950 ring-2 ring-ink-950">
                  {totalAttention > 9 ? '9+' : totalAttention}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('overview')}
              className="flex shrink-0 items-center gap-2.5 rounded-xl py-1 pr-2 text-left transition hover:opacity-90"
            >
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-blood-500 to-blood-700 text-white shadow-md shadow-blood-600/30">
                <Shield className="h-4 w-4" />
              </span>
              <span className="leading-none">
                <span className="block text-sm font-black tracking-tight text-white">
                  WAR <span className="text-blood-500">TCG</span>
                </span>
                <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500">
                  Admin
                </span>
              </span>
            </button>

            {activeMeta && (
              <div className="hidden min-w-0 items-center gap-2 text-xs sm:flex">
                <span className="text-zinc-700">/</span>
                <span className="truncate font-bold text-zinc-200">{activeMeta.label}</span>
                {breadcrumbExtra && (
                  <>
                    <span className="text-zinc-700">/</span>
                    <span className="truncate font-black text-white">{breadcrumbExtra}</span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Top-Right: Quick Triage Pills + App Link + Sign Out */}
          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden items-center gap-1.5 md:flex">
              {pendingClaimCount > 0 && activeTab !== 'board' && (
                <button
                  type="button"
                  onClick={() => onSelectTab('board')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 px-2.5 py-1.5 text-xs font-bold text-amber-200 ring-1 ring-amber-400/30 transition hover:bg-amber-400/25"
                >
                  <Award className="h-3.5 w-3.5" />
                  {pendingClaimCount} {pendingClaimCount === 1 ? 'bounty claim' : 'bounty claims'}
                </button>
              )}
              {pendingProxyCount > 0 && activeTab !== 'shop' && (
                <button
                  type="button"
                  onClick={() => onSelectTab('shop')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 px-2.5 py-1.5 text-xs font-bold text-amber-200 ring-1 ring-amber-400/30 transition hover:bg-amber-400/25"
                >
                  <Store className="h-3.5 w-3.5" />
                  {pendingProxyCount} {pendingProxyCount === 1 ? 'order' : 'orders'}
                </button>
              )}
              {openPriceReportCount > 0 && activeTab !== 'prices' && (
                <button
                  type="button"
                  onClick={() => onSelectTab('prices')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 px-2.5 py-1.5 text-xs font-bold text-amber-200 ring-1 ring-amber-400/30 transition hover:bg-amber-400/25"
                >
                  <Flag className="h-3.5 w-3.5" />
                  {openPriceReportCount} {openPriceReportCount === 1 ? 'price flag' : 'price flags'}
                </button>
              )}
              {openScanMistakeCount > 0 && activeTab !== 'catalog' && (
                <button
                  type="button"
                  onClick={() => onSelectTab('catalog')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 px-2.5 py-1.5 text-xs font-bold text-sky-200 ring-1 ring-sky-400/35 transition hover:bg-sky-500/25"
                >
                  <ScanLine className="h-3.5 w-3.5" />
                  {openScanMistakeCount} {openScanMistakeCount === 1 ? 'misscan' : 'misscans'}
                </button>
              )}
              {pendingFeatureCount > 0 && activeTab !== 'features' && (
                <button
                  type="button"
                  onClick={() => onSelectTab('features')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 px-2.5 py-1.5 text-xs font-bold text-amber-200 ring-1 ring-amber-400/30 transition hover:bg-amber-400/25"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  {pendingFeatureCount} {pendingFeatureCount === 1 ? 'idea' : 'ideas'}
                </button>
              )}
              {openBugCount > 0 && activeTab !== 'bugs' && (
                <button
                  type="button"
                  onClick={() => onSelectTab('bugs')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-ink-850 px-2.5 py-1.5 text-xs font-bold text-zinc-300 ring-1 ring-white/10 transition hover:bg-ink-800 hover:text-white"
                >
                  <Bug className="h-3.5 w-3.5 text-amber-300" />
                  {openBugCount} {openBugCount === 1 ? 'bug' : 'bugs'}
                </button>
              )}
            </div>

            <a
              href={import.meta.env.BASE_URL}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink-900 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-ink-800 hover:text-white"
            >
              <span>Open app</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400" />
            </a>

            <button
              type="button"
              onClick={onSignOut}
              title={`Sign out (${user?.email || ''})`}
              aria-label="Sign out"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold text-zinc-400 transition hover:bg-white/5 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* ---- Mobile/Tablet Slide-Over Backdrop ---- */}
      {sidebarOpen && (
        <div
          onClick={onCloseSidebar}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] lg:hidden animate-fade-in"
        />
      )}

      {/* ---- Main Body: Docked Collapsible Sidebar (Desktop) + Workspace ---- */}
      <div className="flex min-h-[calc(100dvh-4rem)]">
        {/* Mobile/Tablet Slide-Over Drawer */}
        <aside
          aria-label="Admin navigation"
          className={`fixed inset-y-0 left-0 z-50 w-72 border-r border-white/[0.07] bg-ink-950 shadow-2xl shadow-black/80 transition-transform duration-200 ease-out lg:hidden ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {sidebarContent}
        </aside>

        {/* Desktop Collapsible Side Panel */}
        <aside
          aria-label="Admin navigation"
          className={`hidden shrink-0 border-r border-white/[0.07] bg-ink-950/95 transition-[width,opacity] duration-200 ease-out lg:sticky lg:top-16 lg:block lg:h-[calc(100dvh-4rem)] ${
            sidebarOpen ? 'w-72 opacity-100' : 'w-0 overflow-hidden border-r-0 opacity-0'
          }`}
        >
          <div className="h-full w-72">{sidebarContent}</div>
        </aside>

        {/* Main Workspace Canvas */}
        <main className="min-w-0 flex-1">
          <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {activeMeta && !breadcrumbExtra && (
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/[0.06] pb-4">
                <div>
                  <h1 className="text-2xl font-black tracking-tight text-white lg:text-[26px]">
                    {activeMeta.label}
                  </h1>
                  {activeMeta.description && (
                    <p className="mt-1 text-sm text-zinc-400">{activeMeta.description}</p>
                  )}
                </div>
              </div>
            )}

            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
