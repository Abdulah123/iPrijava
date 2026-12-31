import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Database,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatTimeBs, translateErrorToBs } from '../lib/i18nBs';
import type { StaffUser } from '../types/iprijava';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  locked?: boolean;
  badge?: string;
}

interface PortalShellProps {
  portalTitle: string;
  roleLabel: string;
  activeTab: string;
  onSelectTab: (id: string) => void;
  navItems: NavItem[];
  activeUser: StaffUser | null;
  breadcrumbContext: string;
  primaryAction?: React.ReactNode;
  headerBadge?: React.ReactNode;
  locale?: 'en' | 'bs';
  children: React.ReactNode;
}

export function PortalShell({
  portalTitle,
  roleLabel,
  activeTab,
  onSelectTab,
  navItems,
  activeUser,
  breadcrumbContext,
  primaryAction,
  headerBadge,
  locale = 'en',
  children,
}: PortalShellProps) {
  const {
    envConfig,
    updateEnvConfig,
    supabaseReady,
    n8nReady,
    liveError,
    isLoadingLive,
    isBackgroundSyncing,
    realtimeStatus,
    lastSyncedAt,
    refreshLiveData,
    logout,
  } = useApp();

  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [formCfg, setFormCfg] = useState(envConfig);

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    updateEnvConfig(formCfg);
    setConfigOpen(false);
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login');
  };

  if (!activeUser) {
    return null;
  }

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label ?? portalTitle;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200">
        <Link
          to={`/${activeUser.role}`}
          className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          iPrijava
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-2 text-slate-500 hover:text-slate-900 rounded-md"
          aria-label={locale === 'bs' ? 'Zatvori navigaciju' : 'Close navigation'}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-5 py-4 border-b border-slate-100">
        <p className="text-xs font-medium text-slate-500">{roleLabel}</p>
        <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">{activeUser.full_name}</p>
        <p className="text-xs text-slate-500 truncate">{activeUser.email}</p>
      </div>

      <nav
        className="flex-1 px-3 py-4 space-y-1 overflow-y-auto"
        aria-label={locale === 'bs' ? 'Sekcije portala' : 'Portal sections'}
      >
        {navItems.map((item) => {
          const isActive = item.id === activeTab;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-teal-950 text-white'
                  : item.locked
                  ? 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge && (
                <span
                  className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${
                    isActive
                      ? 'bg-white/15 text-white'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 space-y-1.5">
        <button
          type="button"
          disabled={isLoadingLive || isBackgroundSyncing}
          onClick={() => void refreshLiveData()}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-teal-950 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
        >
          <span className="flex items-center gap-2.5">
            <RefreshCw
              className={`w-4 h-4 shrink-0 ${isLoadingLive || isBackgroundSyncing ? 'animate-spin' : ''}`}
            />
            <span className="text-[#072f02]">
              {isLoadingLive || isBackgroundSyncing
                ? locale === 'bs'
                  ? 'Osvježavanje...'
                  : 'Refreshing...'
                : locale === 'bs'
                ? 'Osvježi bazu podataka'
                : 'Refresh Database'}
            </span>
          </span>
          {lastSyncedAt && (
            <span className="font-mono text-[10px] text-teal-800 tabular-nums">
              {locale === 'bs'
                ? formatTimeBs(lastSyncedAt)
                : new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </button>

        {activeUser.role === 'superadmin' && (
          <button
            type="button"
            onClick={() => {
              setFormCfg(envConfig);
              setConfigOpen(true);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Integrations</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>{locale === 'bs' ? 'Odjavi se' : 'Sign Out'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label={locale === 'bs' ? 'Otvori navigaciju' : 'Open navigation'}
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 hidden sm:inline truncate">{portalTitle}</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="text-slate-500 hidden md:inline truncate">{breadcrumbContext}</span>
              <span className="text-slate-300 hidden md:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {supabaseReady && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      realtimeStatus === 'live'
                        ? 'bg-emerald-500'
                        : realtimeStatus === 'polling'
                        ? 'bg-amber-500'
                        : 'bg-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-slate-700 hidden sm:inline">
                    {realtimeStatus === 'live'
                      ? locale === 'bs'
                        ? 'Uživo'
                        : 'Live'
                      : realtimeStatus === 'polling'
                      ? locale === 'bs'
                        ? 'Automatski'
                        : 'Polling'
                      : locale === 'bs'
                      ? 'Spajanje'
                      : 'Syncing'}
                  </span>
                </span>
                {lastSyncedAt && (
                  <span
                    className="hidden md:inline font-mono text-[11px] text-slate-400 tabular-nums"
                    title={
                      locale === 'bs'
                        ? `Zadnje ažuriranje: ${formatTimeBs(lastSyncedAt)}`
                        : `Last updated: ${new Date(lastSyncedAt).toLocaleTimeString()}`
                    }
                  >
                    {locale === 'bs'
                      ? formatTimeBs(lastSyncedAt)
                      : new Date(lastSyncedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void refreshLiveData()}
                  disabled={isLoadingLive || isBackgroundSyncing}
                  title={locale === 'bs' ? 'Osvježi podatke' : 'Refresh data'}
                  aria-label={locale === 'bs' ? 'Osvježi podatke' : 'Refresh data'}
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoadingLive || isBackgroundSyncing ? 'animate-spin text-teal-800' : ''}`}
                  />
                </button>
              </div>
            )}
            {headerBadge}
            {primaryAction}
          </div>
        </header>

        {liveError && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center justify-between gap-4">
            <span>
              {locale === 'bs'
                ? `Greška pri sinhronizaciji sa bazom: ${translateErrorToBs(liveError)}`
                : `Supabase sync error: ${liveError}`}
            </span>
            <button
              type="button"
              onClick={() => void refreshLiveData()}
              className="font-medium underline whitespace-nowrap shrink-0"
            >
              {locale === 'bs' ? 'Pokušaj ponovo' : 'Retry Sync'}
            </button>
          </div>
        )}

        {isLoadingLive && !lastSyncedAt && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 bg-slate-100 border border-slate-200 rounded-lg text-xs text-slate-700">
            {locale === 'bs'
              ? 'Učitavanje podataka iz baze...'
              : 'Loading records from Supabase...'}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto">{children}</main>
      </div>

      {activeUser.role === 'superadmin' && configOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-5 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Supabase & n8n Configuration
              </h2>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
                aria-label="Close settings"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Supabase: {supabaseReady ? 'Configured' : 'Not configured'} · n8n Webhook:{' '}
              {n8nReady ? 'Configured' : 'Not configured'}
            </p>

            <form onSubmit={handleSaveConfig} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  VITE_SUPABASE_URL
                </label>
                <input
                  type="url"
                  value={formCfg.supabaseUrl}
                  onChange={(e) => setFormCfg({ ...formCfg, supabaseUrl: e.target.value })}
                  placeholder="https://your-project.supabase.co"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  VITE_SUPABASE_ANON_KEY
                </label>
                <input
                  type="text"
                  value={formCfg.supabaseAnonKey}
                  onChange={(e) => setFormCfg({ ...formCfg, supabaseAnonKey: e.target.value })}
                  placeholder="eyJ..."
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  VITE_N8N_WEBHOOK_URL
                </label>
                <input
                  type="url"
                  value={formCfg.n8nWebhookUrl}
                  onChange={(e) => setFormCfg({ ...formCfg, n8nWebhookUrl: e.target.value })}
                  placeholder="https://sequel-duchess-usage.ngrok-free.dev/webhook/iprijava-chat"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setConfigOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>Save Configuration</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
