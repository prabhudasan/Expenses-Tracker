import React, { useEffect, useState } from 'react';
import {
  Wallet,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  User,
  Building2,
  Check,
  Calendar,
} from 'lucide-react';
import { AppMode, CompanyInfo } from '../types/index.ts';
import { applyThemeToDocument } from '../utils/theme.ts';
import { storage } from '../services/storage.ts';

export interface OnboardingResult {
  userName: string;
  appMode: AppMode;
  companyInfo?: CompanyInfo;
  financialYearStartMonth: number;
}

interface WelcomeScreenProps {
  initialUserName?: string;
  initialMode?: AppMode;
  initialCompanyInfo?: CompanyInfo;
  initialFinancialYearStartMonth?: number;
  onComplete: (result: OnboardingResult) => void;
}

const MONTH_OPTIONS = [
  { value: 4, label: 'April – March (Default)' },
  { value: 1, label: 'January – December' },
  { value: 7, label: 'July – June' },
  { value: 10, label: 'October – September' },
  { value: 2, label: 'February – January' },
  { value: 3, label: 'March – February' },
  { value: 5, label: 'May – April' },
  { value: 6, label: 'June – May' },
  { value: 8, label: 'August – July' },
  { value: 9, label: 'September – August' },
  { value: 11, label: 'November – October' },
  { value: 12, label: 'December – November' },
];

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  initialUserName = '',
  initialMode,
  initialCompanyInfo,
  initialFinancialYearStartMonth = 4,
  onComplete,
}) => {
  const hasExistingName = Boolean(initialUserName?.trim());
  const startStep: 1 | 2 | 3 = hasExistingName && !initialMode ? 2 : 1;

  const [step, setStep] = useState<1 | 2 | 3>(startStep);
  const [userName, setUserName] = useState(initialUserName);
  const [selectedMode, setSelectedMode] = useState<AppMode | null>(initialMode ?? null);

  const [companyName, setCompanyName] = useState(initialCompanyInfo?.companyName ?? '');
  const [companyAddress, setCompanyAddress] = useState(initialCompanyInfo?.address ?? '');
  const [contactNumber, setContactNumber] = useState(initialCompanyInfo?.contactNumber ?? '');
  const [email, setEmail] = useState(initialCompanyInfo?.email ?? '');
  const [gstin, setGstin] = useState(initialCompanyInfo?.gstin ?? '');
  const [financialYearStartMonth, setFinancialYearStartMonth] = useState<number>(
    initialFinancialYearStartMonth || 4
  );

  const [error, setError] = useState<string | null>(null);

  const totalSteps = selectedMode === 'official' ? 3 : 2;

  useEffect(() => {
    const previewMode: AppMode = selectedMode === 'official' ? 'official' : 'personal';
    applyThemeToDocument(storage.getSettings().theme, previewMode);
  }, [selectedMode]);

  const handleStep1Next = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = userName.trim();
    if (!trimmed) {
      setError('Please enter your name to continue.');
      return;
    }
    setError(null);
    setStep(2);
  };

  const handleStep2Next = () => {
    if (!selectedMode) {
      setError('Please select either Personal or Official / Business mode.');
      return;
    }
    setError(null);

    if (selectedMode === 'personal') {
      onComplete({
        userName: userName.trim(),
        appMode: 'personal',
        financialYearStartMonth,
      });
      return;
    }

    setStep(3);
  };

  const handleStep3Submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCompany = companyName.trim();
    if (!trimmedCompany) {
      setError('Company Name is required for Official / Business mode.');
      return;
    }
    setError(null);

    const trimmedAddress = companyAddress.trim();
    const trimmedPhone = contactNumber.trim();
    const trimmedEmail = email.trim();
    const trimmedGstin = gstin.trim().toUpperCase();

    onComplete({
      userName: userName.trim(),
      appMode: 'official',
      companyInfo: {
        companyName: trimmedCompany,
        ...(trimmedAddress ? { address: trimmedAddress } : {}),
        ...(trimmedPhone ? { contactNumber: trimmedPhone } : {}),
        ...(trimmedEmail ? { email: trimmedEmail } : {}),
        ...(trimmedGstin ? { gstin: trimmedGstin } : {}),
      },
      financialYearStartMonth,
    });
  };

  return (
    <div
      data-testid="welcome-screen"
      className="min-h-[100dvh] w-full flex items-center justify-center liquid-canvas text-slate-900 dark:text-slate-100 px-4 pt-[max(1.5rem,var(--app-safe-top))] pb-[max(1.5rem,var(--app-safe-bottom))] pl-[max(1rem,var(--app-safe-left))] pr-[max(1rem,var(--app-safe-right))]"
    >
      <div className="w-full max-w-xl glass-hero rounded-[30px] p-6 sm:p-8 space-y-6">
        {/* Brand & Step Progress */}
        <div className="space-y-3 border-b border-slate-200/60 dark:border-white/10 pb-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center text-white ${
                  selectedMode === 'official'
                    ? 'bg-gradient-to-br from-[#0F766E] to-[#115E59] shadow-[0_8px_20px_-6px_rgba(15,118,110,0.5),inset_0_1px_0_rgba(255,255,255,0.30)]'
                    : 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB] shadow-[0_8px_20px_-6px_rgba(10,102,229,0.5),inset_0_1px_0_rgba(255,255,255,0.35)]'
                }`}
              >
                <Wallet className="w-5.5 h-5.5 stroke-[2.2]" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                  Expense Tracker
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Initial Application Setup
                </p>
              </div>
            </div>

            <div
              data-testid="welcome-step-indicator"
              className="text-xs font-semibold text-slate-700 dark:text-slate-200 glass-subcard px-3 py-1.5 rounded-xl tabular-nums"
            >
              Step {step} of {totalSteps}
            </div>
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-200/75 dark:bg-white/[0.08] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                selectedMode === 'official'
                  ? 'bg-gradient-to-r from-[#0F766E] to-[#2DD4BF]'
                  : 'bg-gradient-to-r from-[#0A66E5] to-[#38BDF8]'
              }`}
              style={{ width: `${Math.round((step / totalSteps) * 100)}%` }}
            />
          </div>
        </div>

        {/* Step 1: User Information */}
        {step === 1 && (
          <form onSubmit={handleStep1Next} className="space-y-5" noValidate>
            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                What should we call you?
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Your name personalizes your workspace and appears on financial statements.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="welcome-user-name"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                User Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="welcome-user-name"
                data-testid="welcome-name-input"
                type="text"
                inputMode="text"
                autoCapitalize="words"
                enterKeyHint="next"
                autoFocus
                maxLength={60}
                value={userName}
                onChange={(e) => {
                  setUserName(e.target.value);
                  if (error && e.target.value.trim()) {
                    setError(null);
                  }
                }}
                placeholder="Enter your name"
                className="w-full rounded-2xl glass-input px-4 py-3 text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0A66E5] focus:border-[#0A66E5]"
              />
              {error && (
                <p
                  data-testid="welcome-error"
                  role="alert"
                  className="flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 pt-1"
                >
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{error}</span>
                </p>
              )}
            </div>

            <button
              type="submit"
              data-testid="welcome-step1-next"
              className="w-full min-h-[46px] py-3 px-5 rounded-2xl bg-gradient-to-br from-[#0A66E5] to-[#2563EB] hover:from-[#1D74ED] hover:to-[#3B82F6] text-white text-sm font-bold shadow-[0_10px_24px_-8px_rgba(10,102,229,0.55),inset_0_1px_0_rgba(255,255,255,0.35)] flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer"
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        {/* Step 2: Select Application Usage (Single Exclusive Mode) */}
        {step === 2 && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                How do you intend to use this Expense Tracker?
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Select one mode for this workspace. You can switch modes later in Settings with full data protection.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* OPTION A – PERSONAL */}
              <button
                type="button"
                data-testid="welcome-mode-personal"
                aria-pressed={selectedMode === 'personal'}
                onClick={() => {
                  setSelectedMode('personal');
                  setError(null);
                }}
                className={`relative text-left rounded-[22px] p-4 sm:p-5 transition-all cursor-pointer flex flex-col justify-between gap-4 min-h-[164px] active:scale-[0.99] ${
                  selectedMode === 'personal'
                    ? 'glass-nav-active-personal ring-2 ring-[#0A66E5]/30'
                    : 'glass-subcard hover:bg-white/75 dark:hover:bg-white/[0.08]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0A66E5] to-[#2563EB] text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                    <User className="w-5 h-5" />
                  </div>
                  <span
                    className={`w-6 h-6 rounded-full border flex items-center justify-center flex-shrink-0 transition-colors ${
                      selectedMode === 'personal'
                        ? 'bg-[#0A66E5] border-[#0A66E5] text-white'
                        : 'border-slate-300/80 dark:border-slate-600'
                    }`}
                  >
                    {selectedMode === 'personal' && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>
                </div>
                <div className="space-y-1">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-[#0A66E5] dark:text-[#60A5FA]">
                    Option A
                  </span>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Personal
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Track personal income, expenses and financial balances.
                  </p>
                </div>
              </button>

              {/* OPTION B – OFFICIAL / BUSINESS */}
              <button
                type="button"
                data-testid="welcome-mode-official"
                aria-pressed={selectedMode === 'official'}
                onClick={() => {
                  setSelectedMode('official');
                  setError(null);
                }}
                className={`relative text-left rounded-[22px] p-4 sm:p-5 transition-all cursor-pointer flex flex-col justify-between gap-4 min-h-[164px] active:scale-[0.99] ${
                  selectedMode === 'official'
                    ? 'glass-nav-active-official ring-2 ring-[#0F766E]/30'
                    : 'glass-subcard hover:bg-white/75 dark:hover:bg-white/[0.08]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0F766E] to-[#115E59] text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <span
                    className={`w-6 h-6 rounded-full border flex items-center justify-center flex-shrink-0 transition-colors ${
                      selectedMode === 'official'
                        ? 'bg-[#0F766E] border-[#0F766E] text-white'
                        : 'border-slate-300/80 dark:border-slate-600'
                    }`}
                  >
                    {selectedMode === 'official' && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>
                </div>
                <div className="space-y-1">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-[#0F766E] dark:text-[#2DD4BF]">
                    Option B
                  </span>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Official / Business
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Manage company income, business expenses, operational costs and financial records.
                  </p>
                </div>
              </button>
            </div>

            {error && (
              <p
                data-testid="welcome-error"
                role="alert"
                className="flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400"
              >
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{error}</span>
              </p>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                data-testid="welcome-step2-back"
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-800 dark:text-slate-200 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>

              <button
                type="button"
                data-testid="welcome-step2-next"
                onClick={handleStep2Next}
                className={`min-h-[44px] flex-1 sm:flex-initial sm:min-w-[160px] px-5 py-2.5 rounded-2xl text-white text-sm font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer ${
                  selectedMode === 'official'
                    ? 'bg-gradient-to-br from-[#0F766E] to-[#115E59] shadow-[0_8px_20px_-6px_rgba(15,118,110,0.5),inset_0_1px_0_rgba(255,255,255,0.28)]'
                    : 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB] shadow-[0_8px_20px_-6px_rgba(10,102,229,0.5),inset_0_1px_0_rgba(255,255,255,0.35)]'
                }`}
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Conditional Company Information (Official / Business Mode Only) */}
        {step === 3 && selectedMode === 'official' && (
          <form onSubmit={handleStep3Submit} className="space-y-4" noValidate>
            <div className="space-y-1">
              <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                Company Information
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Your company name appears in headers and statements. Optional fields may be left blank.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="welcome-company-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Company Name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="welcome-company-name"
                  data-testid="welcome-company-name-input"
                  type="text"
                  autoFocus
                  maxLength={100}
                  value={companyName}
                  onChange={(e) => {
                    setCompanyName(e.target.value);
                    if (error && e.target.value.trim()) setError(null);
                  }}
                  placeholder="Enter registered company or organization name"
                  className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                />
              </div>

              <div>
                <label
                  htmlFor="welcome-company-address"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Company Address <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  id="welcome-company-address"
                  data-testid="welcome-company-address-input"
                  type="text"
                  maxLength={160}
                  value={companyAddress}
                  onChange={(e) => setCompanyAddress(e.target.value)}
                  placeholder="Street, city, state, postal code"
                  className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="welcome-company-phone"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Contact Number <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    id="welcome-company-phone"
                    data-testid="welcome-company-phone-input"
                    type="tel"
                    maxLength={24}
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="Phone or mobile number"
                    className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="welcome-company-email"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Email Address <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    id="welcome-company-email"
                    data-testid="welcome-company-email-input"
                    type="email"
                    maxLength={80}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="accounts@company.com"
                    className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="welcome-company-gstin"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    GSTIN <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    id="welcome-company-gstin"
                    data-testid="welcome-company-gstin-input"
                    type="text"
                    maxLength={20}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    placeholder="e.g. 27ABCDE1234F1Z5"
                    className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm font-mono uppercase text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="welcome-fy-select"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    <Calendar className="w-3.5 h-3.5 text-[#0F766E] dark:text-[#2DD4BF]" />
                    <span>Financial Year</span>
                  </label>
                  <select
                    id="welcome-fy-select"
                    data-testid="welcome-fy-select"
                    value={financialYearStartMonth}
                    onChange={(e) => setFinancialYearStartMonth(Number(e.target.value))}
                    className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  >
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {error && (
              <p
                data-testid="welcome-error"
                role="alert"
                className="flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400"
              >
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{error}</span>
              </p>
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                data-testid="welcome-step3-back"
                onClick={() => {
                  setError(null);
                  setStep(2);
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-800 dark:text-slate-200 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>

              <button
                type="submit"
                data-testid="welcome-finish-btn"
                className="min-h-[44px] flex-1 sm:flex-initial sm:min-w-[180px] px-5 py-2.5 rounded-2xl bg-gradient-to-br from-[#0F766E] to-[#115E59] text-white text-sm font-bold shadow-[0_8px_20px_-6px_rgba(15,118,110,0.5),inset_0_1px_0_rgba(255,255,255,0.28)] flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer"
              >
                <span>Complete Setup</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
