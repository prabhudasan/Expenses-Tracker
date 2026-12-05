import React, { useState } from 'react';
import {
  LayoutDashboard,
  ArrowUpRight,
  ArrowDownLeft,
  ReceiptText,
  BarChart3,
  Settings,
  Calendar,
  Wallet,
  Menu,
  X,
  Moon,
  Sun,
} from 'lucide-react';
import { AppMode, AppSettings } from '../types/index.ts';
import { formatFinancialYearLabel } from '../utils/calculations.ts';
import { OfflineIndicator } from './PWAInstallButton.tsx';

export type ActiveSection =
  | 'dashboard'
  | 'money_spent'
  | 'money_received'
  | 'register'
  | 'reports'
  | 'settings';

interface LayoutProps {
  activeSection: ActiveSection;
  onSelectSection: (section: ActiveSection) => void;
  settings: AppSettings;
  activeMode: AppMode;
  onToggleDarkMode: (enabled: boolean) => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activeSection,
  onSelectSection,
  settings,
  activeMode,
  onToggleDarkMode,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isDarkMode = settings.theme === 'dark';
  const isOfficial = activeMode === 'official';

  const navItems: {
    id: ActiveSection;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
    { id: 'money_spent', label: 'Money Spent', shortLabel: 'Spent', icon: ArrowUpRight },
    { id: 'money_received', label: 'Money Received', shortLabel: 'Received', icon: ArrowDownLeft },
    { id: 'register', label: 'Transaction Register', shortLabel: 'Register', icon: ReceiptText },
    { id: 'reports', label: 'Statements & Reports', shortLabel: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings & Backup', shortLabel: 'Settings', icon: Settings },
  ];

  // Primary daily thumb-zone destinations on mobile floating dock (Settings sits in mobile header + drawer)
  const mobileBottomNavItems = navItems.filter((item) => item.id !== 'settings');

  const { fyLabel, rangeLabel } = formatFinancialYearLabel(settings.financialYearStartMonth);

  const cleanUserName = settings.userName?.trim();
  const officialCompanyName = settings.companyInfo?.companyName?.trim();

  const primaryEntityName = isOfficial
    ? officialCompanyName || cleanUserName || 'Official Finance'
    : cleanUserName || 'Personal Finance';

  const dashboardHeaderPrimary = isOfficial
    ? cleanUserName || officialCompanyName || 'Official Finance'
    : primaryEntityName;

  const dashboardHeaderSecondary = isOfficial
    ? officialCompanyName || 'Official Mode'
    : 'Personal Mode';

  const accentEmblem = isOfficial
    ? 'bg-gradient-to-br from-[#0F766E] to-[#115E59] shadow-[0_8px_20px_-6px_rgba(15,118,110,0.48),inset_0_1px_0_rgba(255,255,255,0.30)]'
    : 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB] shadow-[0_8px_20px_-6px_rgba(10,102,229,0.48),inset_0_1px_0_rgba(255,255,255,0.38)]';

  const accentNavActive = isOfficial
    ? 'glass-nav-active-official text-slate-950 dark:text-white font-semibold'
    : 'glass-nav-active-personal text-slate-950 dark:text-white font-semibold';

  const accentSolid = isOfficial ? 'bg-[#0F766E]' : 'bg-[#0A66E5]';
  const accentText = isOfficial
    ? 'text-[#0F766E] dark:text-[#2DD4BF]'
    : 'text-[#0A66E5] dark:text-[#60A5FA]';

  const handleSelectNav = (id: ActiveSection) => {
    onSelectSection(id);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <>
      {/* Brand Lockup & Quiet Financial Year Metadata */}
      <div className="px-4 pt-4 pb-3.5 border-b border-slate-200/60 dark:border-white/10">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-[14px] ${accentEmblem} flex items-center justify-center text-white flex-shrink-0`}
            >
              <Wallet className="w-[18px] h-[18px] stroke-[2.2]" />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-[13.5px] tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                {settings.appName}
              </h1>
              <p
                data-testid="sidebar-entity-name"
                className="text-xs text-slate-600 dark:text-slate-300 font-medium truncate mt-0.5"
              >
                {primaryEntityName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-2.5 border-t border-slate-200/45 dark:border-white/8">
          <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 tabular-nums">
            <Calendar className={`w-3.5 h-3.5 ${accentText}`} />
            {fyLabel}
          </span>
          <span className="font-medium">{rangeLabel}</span>
        </div>
      </div>

      {/* 6-Module Liquid Glass Navigation */}
      <nav className="flex-1 px-2.5 py-3.5 space-y-1 overflow-y-auto" aria-label="Main navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`nav-${item.id}`}
              onClick={() => handleSelectNav(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-[15px] text-left group cursor-pointer transition-colors duration-75 active:scale-[0.985] ${
                isActive
                  ? accentNavActive
                  : 'text-slate-700 dark:text-slate-300 hover:bg-white/55 dark:hover:bg-white/[0.06] hover:text-slate-950 dark:hover:text-white font-medium border border-transparent'
              }`}
            >
              <Icon
                className={`w-[18px] h-[18px] flex-shrink-0 transition-colors ${
                  isActive
                    ? accentText
                    : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white'
                }`}
              />
              <span className="text-[13px] tracking-tight truncate whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Theme Toggle Footer */}
      <div className="px-3 py-3 border-t border-slate-200/60 dark:border-white/10">
        <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-[15px] glass-subcard">
          <div className="flex items-center gap-2.5 min-w-0">
            {isDarkMode ? (
              <Moon
                className={`w-4 h-4 flex-shrink-0 ${
                  isOfficial ? 'text-[#2DD4BF]' : 'text-[#60A5FA]'
                }`}
              />
            ) : (
              <Sun className="w-4 h-4 text-[#D97706] flex-shrink-0" />
            )}
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
              Dark Mode
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isDarkMode}
            aria-label="Dark Mode"
            data-testid="sidebar-dark-mode-toggle"
            onClick={() => onToggleDarkMode(!isDarkMode)}
            className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full cursor-pointer transition-colors ${
              isDarkMode ? accentSolid : 'bg-slate-300/90 dark:bg-slate-600'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                isDarkMode ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex h-[100dvh] w-screen overflow-hidden liquid-canvas font-sans text-slate-900 dark:text-slate-100 antialiased">
      {/* Desktop Floating Liquid Glass Sidebar */}
      <aside className="hidden md:flex w-[256px] lg:w-[264px] flex-shrink-0 flex-col m-3.5 mr-0 rounded-[26px] glass-panel-elevated overflow-hidden">
        {sidebarContent}
      </aside>

      {/* Mobile Frosted Slide-over Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] flex flex-col glass-panel-elevated rounded-r-[28px] h-full pt-[var(--app-safe-top)] pb-[var(--app-safe-bottom)] pl-[var(--app-safe-left)]">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Floating Translucent Glass Header */}
        <header className="pt-[max(0.5rem,var(--app-safe-top))] md:pt-3.5 px-3 sm:px-6 pl-[max(0.75rem,var(--app-safe-left))] pr-[max(0.75rem,var(--app-safe-right))] flex-shrink-0 z-20">
          <div className="max-w-7xl mx-auto h-12 sm:h-14 px-3 sm:px-5 rounded-[20px] glass-panel-elevated flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="md:hidden min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </button>

              {activeSection === 'dashboard' ? (
                <div
                  className="min-w-0 flex flex-col justify-center"
                  data-testid="dashboard-header-title"
                >
                  <h2
                    className="font-bold text-sm sm:text-[15px] text-slate-900 dark:text-white tracking-tight leading-tight truncate"
                    data-testid="dashboard-entity-name"
                    title={dashboardHeaderPrimary}
                  >
                    {dashboardHeaderPrimary}
                  </h2>
                  <span
                    data-testid="dashboard-mode-subtitle"
                    title={dashboardHeaderSecondary}
                    className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight truncate"
                  >
                    {dashboardHeaderSecondary}
                  </span>
                </div>
              ) : (
                <div className="min-w-0 flex flex-col justify-center">
                  <h2 className="font-bold text-sm sm:text-[15px] text-slate-900 dark:text-white tracking-tight leading-tight truncate">
                    {navItems.find((n) => n.id === activeSection)?.label}
                  </h2>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight truncate hidden sm:block">
                    {primaryEntityName}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {activeSection !== 'money_spent' && (
                <button
                  type="button"
                  data-testid="header-money-spent-btn"
                  onClick={() => onSelectSection('money_spent')}
                  className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 bg-gradient-to-br from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold shadow-[0_6px_16px_-5px_rgba(225,29,72,0.45),inset_0_1px_0_rgba(255,255,255,0.3)] transition-all active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>Money Spent</span>
                </button>
              )}

              {activeSection !== 'money_received' && (
                <button
                  type="button"
                  data-testid="header-money-received-btn"
                  onClick={() => onSelectSection('money_received')}
                  className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 bg-gradient-to-br from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold shadow-[0_6px_16px_-5px_rgba(5,150,105,0.45),inset_0_1px_0_rgba(255,255,255,0.3)] transition-all active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  <span>Money Received</span>
                </button>
              )}

              <button
                type="button"
                data-testid="mobile-header-settings-btn"
                onClick={() => handleSelectNav('settings')}
                aria-label="Settings & Backup"
                className={`md:hidden min-h-[44px] min-w-[44px] -mr-1.5 flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                  activeSection === 'settings'
                    ? `${accentEmblem} text-white`
                    : 'text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10'
                }`}
              >
                <Settings className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => onToggleDarkMode(!isDarkMode)}
                aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                className="hidden sm:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl glass-subcard text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                {isDarkMode ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-slate-700" />
                )}
              </button>

              <span className="hidden lg:inline text-xs font-semibold text-slate-600 dark:text-slate-300 pl-2.5 border-l border-slate-300/60 dark:border-white/10 tabular-nums whitespace-nowrap">
                {settings.currency} ({settings.currencySymbol})
              </span>
            </div>
          </div>
        </header>

        {/* Scrollable Viewport */}
        <main className="flex-1 overflow-y-auto px-3 sm:px-6 pt-3.5 sm:pt-4 pb-[calc(5.25rem+var(--app-safe-bottom))] md:pb-7 pl-[max(0.75rem,var(--app-safe-left))] pr-[max(0.75rem,var(--app-safe-right))]">
          <div className="max-w-7xl mx-auto space-y-5">{children}</div>
        </main>

        {/* Floating Mobile Glass Dock (<=15% sticky height cap, comfortable >=44px touch targets) */}
        <nav
          className="md:hidden fixed bottom-[max(0.5rem,var(--app-safe-bottom))] inset-x-3 z-30 rounded-[22px] glass-panel-elevated flex items-center justify-around px-1.5 h-[56px]"
          aria-label="Mobile navigation"
        >
          {mobileBottomNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center min-h-[44px] py-1 px-2.5 rounded-[14px] min-w-[54px] cursor-pointer transition-all duration-150 active:scale-95 ${
                  isActive
                    ? isOfficial
                      ? 'glass-nav-active-official text-[#0F766E] dark:text-[#2DD4BF] font-bold'
                      : 'glass-nav-active-personal text-[#0A66E5] dark:text-[#60A5FA] font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                <Icon
                  className={`w-[18px] h-[18px] ${
                    isActive ? accentText : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span className="text-[10px] mt-0.5 leading-tight whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <OfflineIndicator />
    </div>
  );
};
