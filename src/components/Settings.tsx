import React, { useState, useEffect } from 'react';
import {
  AppMode,
  AppSettings,
  Category,
  CompanyInfo,
  Expense,
  TransactionType,
} from '../types/index.ts';
import {
  formatDisplayDate,
  formatFinancialYearLabel,
} from '../utils/calculations.ts';
import {
  exportBackupToExcel,
  parseAndValidateExcelImport,
  ExcelImportPreview,
} from '../utils/excelImport.ts';
import {
  Tag,
  Database,
  Download,
  Upload,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  Edit2,
  HardDrive,
  X,
  ShieldCheck,
  User,
  Building2,
  Sliders,
  ArrowLeftRight,
  Calendar,
} from 'lucide-react';

export interface ExcelImportSummaryResult {
  success: boolean;
  importedCount: number;
  skippedDuplicatesCount: number;
  rejectedInvalidCount: number;
  categoriesAddedCount: number;
  rolledBack?: boolean;
  message: string;
}

interface SettingsProps {
  settings: AppSettings;
  activeMode: AppMode;
  categories: Category[];
  expenses: Expense[];
  onAddCategory: (
    name: string,
    type: 'personal' | 'official' | 'both',
    transactionType: TransactionType
  ) => void;
  onUpdateCategory: (id: string, name: string) => void;
  onDeleteCategory: (id: string) => void;
  onExportBackup: () => void;
  onRestoreBackup: (fileContent: string) => { success: boolean; message: string; count?: number };
  onCommitExcelImport: (preview: ExcelImportPreview) => ExcelImportSummaryResult;
  onUpdateUserName: (userName: string) => void;
  onUpdateCompanyInfo: (companyInfo: CompanyInfo) => void;
  onUpdateFinancialYear: (startMonth: number) => void;
  onSwitchAppMode: (nextMode: AppMode, companyInfo?: CompanyInfo) => void;
  onResetDatabase: () => void;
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

export const SettingsComponent: React.FC<SettingsProps> = ({
  settings,
  activeMode,
  categories,
  expenses,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
  onExportBackup,
  onRestoreBackup,
  onCommitExcelImport,
  onUpdateUserName,
  onUpdateCompanyInfo,
  onUpdateFinancialYear,
  onSwitchAppMode,
  onResetDatabase,
}) => {
  const [activeTab, setActiveTab] = useState<'general' | 'categories' | 'backup'>('general');

  // Category management states (scoped strictly to activeMode)
  const [newCatName, setNewCatName] = useState('');
  const [newCatTxType, setNewCatTxType] = useState<TransactionType>('spent');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');

  // User Profile Edit states
  const [isEditingUserName, setIsEditingUserName] = useState(false);
  const [userNameDraft, setUserNameDraft] = useState(settings.userName || '');
  const [userNameError, setUserNameError] = useState<string | null>(null);

  // Company Information Edit states (Official mode)
  const [isEditingCompany, setIsEditingCompany] = useState(false);
  const [companyNameDraft, setCompanyNameDraft] = useState(settings.companyInfo?.companyName || '');
  const [companyAddressDraft, setCompanyAddressDraft] = useState(settings.companyInfo?.address || '');
  const [companyPhoneDraft, setCompanyPhoneDraft] = useState(settings.companyInfo?.contactNumber || '');
  const [companyEmailDraft, setCompanyEmailDraft] = useState(settings.companyInfo?.email || '');
  const [companyGstinDraft, setCompanyGstinDraft] = useState(settings.companyInfo?.gstin || '');
  const [companyError, setCompanyError] = useState<string | null>(null);

  // Explicit Mode Switch Confirmation Modal
  const [pendingModeSwitch, setPendingModeSwitch] = useState<AppMode | null>(null);
  const [switchCompanyName, setSwitchCompanyName] = useState(settings.companyInfo?.companyName || '');
  const [switchCompanyAddress, setSwitchCompanyAddress] = useState(settings.companyInfo?.address || '');
  const [switchCompanyPhone, setSwitchCompanyPhone] = useState(settings.companyInfo?.contactNumber || '');
  const [switchCompanyEmail, setSwitchCompanyEmail] = useState(settings.companyInfo?.email || '');
  const [switchCompanyGstin, setSwitchCompanyGstin] = useState(settings.companyInfo?.gstin || '');
  const [switchError, setSwitchError] = useState<string | null>(null);

  // Backup & Restore states
  const [restoreMessage, setRestoreMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // Excel Import Preview & Post-Import Summary states
  const [excelPreview, setExcelPreview] = useState<{ fileName: string; preview: ExcelImportPreview } | null>(null);
  const [excelImportResult, setExcelImportResult] = useState<ExcelImportSummaryResult | null>(null);

  useEffect(() => {
    setUserNameDraft(settings.userName || '');
    setCompanyNameDraft(settings.companyInfo?.companyName || '');
    setCompanyAddressDraft(settings.companyInfo?.address || '');
    setCompanyPhoneDraft(settings.companyInfo?.contactNumber || '');
    setCompanyEmailDraft(settings.companyInfo?.email || '');
    setCompanyGstinDraft(settings.companyInfo?.gstin || '');
  }, [settings]);

  const isPersonal = activeMode === 'personal';
  const modeLabel = isPersonal ? 'Personal' : 'Official / Business';
  const modeExpensesCount = expenses.filter((e) => e.type === activeMode).length;
  const otherModeCount = expenses.filter((e) => e.type !== activeMode).length;
  const { fyLabel, rangeLabel } = formatFinancialYearLabel(settings.financialYearStartMonth);

  const accentBtn = isPersonal
    ? 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB] shadow-[0_8px_18px_-6px_rgba(10,102,229,0.45),inset_0_1px_0_rgba(255,255,255,0.3)] hover:brightness-105'
    : 'bg-gradient-to-br from-[#0F766E] to-[#115E59] shadow-[0_8px_18px_-6px_rgba(15,118,110,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-105';

  const handleAddCategorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newCatName.trim()) {
      onAddCategory(newCatName.trim(), activeMode, newCatTxType);
      setNewCatName('');
    }
  };

  const handleUpdateCatSubmit = (id: string) => {
    if (editingCatName.trim()) {
      onUpdateCategory(id, editingCatName.trim());
      setEditingCatId(null);
      setEditingCatName('');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        const res = onRestoreBackup(content);
        if (res.success) {
          setRestoreMessage({ type: 'success', text: res.message });
        } else {
          setRestoreMessage({ type: 'error', text: res.message });
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExcelFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setExcelImportResult(null);
    setRestoreMessage(null);

    try {
      const buffer: ArrayBuffer =
        typeof file.arrayBuffer === 'function'
          ? await file.arrayBuffer()
          : await new Promise<ArrayBuffer>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result as ArrayBuffer);
              reader.onerror = () => reject(reader.error || new Error('Failed to read selected file.'));
              reader.readAsArrayBuffer(file);
            });

      const preview = parseAndValidateExcelImport(buffer, expenses);
      setExcelPreview({ fileName: file.name, preview });
    } catch (err: any) {
      setRestoreMessage({
        type: 'error',
        text: `Unable to read Excel file "${file.name}": ${err?.message || 'Unexpected error'}`,
      });
    }
  };

  const handleConfirmExcelImport = () => {
    if (!excelPreview || !excelPreview.preview.isValidWorkbook) return;
    const result = onCommitExcelImport(excelPreview.preview);
    setExcelImportResult(result);
    setExcelPreview(null);
    setRestoreMessage({
      type: result.success ? 'success' : 'error',
      text: result.message,
    });
  };

  const openModeSwitchModal = (targetMode: AppMode) => {
    setPendingModeSwitch(targetMode);
    setSwitchCompanyName(settings.companyInfo?.companyName || '');
    setSwitchCompanyAddress(settings.companyInfo?.address || '');
    setSwitchCompanyPhone(settings.companyInfo?.contactNumber || '');
    setSwitchCompanyEmail(settings.companyInfo?.email || '');
    setSwitchCompanyGstin(settings.companyInfo?.gstin || '');
    setSwitchError(null);
  };

  const handleConfirmModeSwitch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingModeSwitch) return;

    if (pendingModeSwitch === 'official') {
      const trimmedName = switchCompanyName.trim();
      if (!trimmedName) {
        setSwitchError('Company Name is mandatory when switching to Official / Business mode.');
        return;
      }
      onSwitchAppMode('official', {
        companyName: trimmedName,
        ...(switchCompanyAddress.trim() ? { address: switchCompanyAddress.trim() } : {}),
        ...(switchCompanyPhone.trim() ? { contactNumber: switchCompanyPhone.trim() } : {}),
        ...(switchCompanyEmail.trim() ? { email: switchCompanyEmail.trim() } : {}),
        ...(switchCompanyGstin.trim() ? { gstin: switchCompanyGstin.trim().toUpperCase() } : {}),
      });
    } else {
      onSwitchAppMode('personal');
    }

    setPendingModeSwitch(null);
    setSwitchError(null);
  };

  const handleSaveCompanyDetails = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = companyNameDraft.trim();
    if (!trimmed) {
      setCompanyError('Company Name cannot be blank.');
      return;
    }
    onUpdateCompanyInfo({
      companyName: trimmed,
      ...(companyAddressDraft.trim() ? { address: companyAddressDraft.trim() } : {}),
      ...(companyPhoneDraft.trim() ? { contactNumber: companyPhoneDraft.trim() } : {}),
      ...(companyEmailDraft.trim() ? { email: companyEmailDraft.trim() } : {}),
      ...(companyGstinDraft.trim() ? { gstin: companyGstinDraft.trim().toUpperCase() } : {}),
    });
    setCompanyError(null);
    setIsEditingCompany(false);
  };

  // Single-mode category groups (strictly scoped to activeMode)
  const categoryGroups: {
    title: string;
    txType: TransactionType;
    headerClass: string;
    badgeClass: string;
    borderClass: string;
    buttonClass: string;
  }[] = [
    {
      title: `${isPersonal ? 'Personal' : 'Official'} – Money Spent Categories`,
      txType: 'spent',
      headerClass: isPersonal
        ? 'bg-sky-500/12 border-sky-400/25 text-[#0A66E5] dark:text-[#60A5FA]'
        : 'bg-teal-600/12 border-teal-500/25 text-[#0F766E] dark:text-[#2DD4BF]',
      badgeClass: isPersonal
        ? 'text-[#0A66E5] dark:text-[#60A5FA]'
        : 'text-[#0F766E] dark:text-[#2DD4BF]',
      borderClass: isPersonal ? 'border-[#0A66E5]' : 'border-[#0F766E]',
      buttonClass: isPersonal
        ? 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB] text-white'
        : 'bg-gradient-to-br from-[#0F766E] to-[#115E59] text-white',
    },
    {
      title: `${isPersonal ? 'Personal' : 'Official'} – Money Received Categories`,
      txType: 'received',
      headerClass:
        'bg-emerald-500/12 border-emerald-400/25 text-emerald-900 dark:text-emerald-200',
      badgeClass: 'text-emerald-700 dark:text-emerald-300',
      borderClass: 'border-emerald-500',
      buttonClass: 'bg-gradient-to-br from-emerald-600 to-emerald-700 text-white',
    },
  ];

  return (
    <div className="space-y-5 sm:space-y-6" data-testid="settings-view">
      {/* Settings Navigation Tabs — Apple Liquid Glass Segmented Bar */}
      <div className="glass-panel p-1.5 rounded-[22px]">
        <div
          role="tablist"
          aria-label="Settings Sections"
          className="glass-segment-track p-1 rounded-[16px] flex flex-wrap sm:inline-flex gap-1 w-full sm:w-auto"
        >
          {[
            { id: 'general', label: 'General & Mode', icon: Sliders },
            { id: 'categories', label: 'Transaction Categories', icon: Tag },
            { id: 'backup', label: 'Backup & Restore', icon: Database },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const activeClass = isPersonal
              ? 'glass-nav-active-personal text-[#0A66E5] dark:text-[#60A5FA]'
              : 'glass-nav-active-official text-[#0F766E] dark:text-[#2DD4BF]';
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`settings-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id as 'general' | 'categories' | 'backup')}
                className={`flex-1 sm:flex-initial min-h-[40px] flex items-center justify-center gap-2 px-4 py-2 rounded-[12px] text-xs font-semibold transition-all cursor-pointer active:scale-[0.985] ${
                  isActive
                    ? activeClass
                    : 'text-slate-600 dark:text-slate-300 border border-transparent hover:bg-white/55 dark:hover:bg-white/[0.06] hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: General Profile, Single-Mode Configuration & Company Info */}
      {activeTab === 'general' && (
        <div className="space-y-5">
          {/* User Name Profile */}
          <div
            data-testid="settings-user-profile"
            className="glass-panel rounded-[24px] p-5 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-2xl border flex items-center justify-center flex-shrink-0 ${
                  isPersonal
                    ? 'bg-sky-500/15 border-sky-400/25 text-[#0A66E5] dark:text-[#60A5FA]'
                    : 'bg-teal-600/12 border-teal-500/25 text-[#0F766E] dark:text-[#2DD4BF]'
                }`}
              >
                <User className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  User Name
                </div>
                {!isEditingUserName && (
                  <div
                    data-testid="settings-current-user-name"
                    className="text-sm font-bold text-slate-900 dark:text-white truncate"
                  >
                    {settings.userName?.trim() || 'Not set'}
                  </div>
                )}
              </div>
            </div>

            {!isEditingUserName ? (
              <button
                type="button"
                data-testid="edit-user-name-btn"
                onClick={() => {
                  setUserNameDraft(settings.userName || '');
                  setUserNameError(null);
                  setIsEditingUserName(true);
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer active:scale-[0.985]"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Edit Name</span>
              </button>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = userNameDraft.trim();
                  if (!trimmed) {
                    setUserNameError('Please enter a valid name.');
                    return;
                  }
                  onUpdateUserName(trimmed);
                  setIsEditingUserName(false);
                  setUserNameError(null);
                }}
                className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto"
              >
                <div className="flex-1 min-w-[200px]">
                  <input
                    type="text"
                    data-testid="edit-user-name-input"
                    value={userNameDraft}
                    maxLength={60}
                    autoCapitalize="words"
                    autoFocus
                    placeholder="Enter your name"
                    onChange={(e) => {
                      setUserNameDraft(e.target.value);
                      if (userNameError && e.target.value.trim()) setUserNameError(null);
                    }}
                    className={`w-full min-h-[40px] glass-input rounded-xl px-3 py-2 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                      isPersonal ? 'focus:ring-[#0A66E5]/60' : 'focus:ring-[#0F766E]/60'
                    }`}
                  />
                  {userNameError && (
                    <p
                      data-testid="edit-user-name-error"
                      className="text-[11px] font-medium text-rose-600 dark:text-rose-400 mt-1"
                    >
                      {userNameError}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    data-testid="save-user-name-btn"
                    className={`min-h-[40px] px-3.5 py-2 ${accentBtn} text-white rounded-xl text-xs font-bold cursor-pointer active:scale-[0.985]`}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    data-testid="cancel-user-name-btn"
                    onClick={() => {
                      setIsEditingUserName(false);
                      setUserNameDraft(settings.userName || '');
                      setUserNameError(null);
                    }}
                    className="min-h-[40px] px-3.5 py-2 glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Active Operating Mode Card + Explicit Confirmation Switch */}
          <div
            data-testid="settings-app-mode-card"
            className="glass-panel rounded-[24px] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center text-white flex-shrink-0 ${
                    isPersonal
                      ? 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB] shadow-[0_8px_18px_-6px_rgba(10,102,229,0.5)]'
                      : 'bg-gradient-to-br from-[#0F766E] to-[#115E59] shadow-[0_8px_18px_-6px_rgba(15,118,110,0.5)]'
                  }`}
                >
                  {isPersonal ? <User className="w-5 h-5" /> : <Building2 className="w-5 h-5" />}
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Active Application Mode
                  </div>
                  <div
                    data-testid="settings-active-mode-label"
                    className="text-base font-bold text-slate-900 dark:text-white mt-0.5"
                  >
                    {modeLabel}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-xl">
                    {isPersonal
                      ? 'The application displays only personal income, expenses, and balances. Official records remain isolated.'
                      : 'The application displays only company income, business expenses, and official ledgers. Personal records remain isolated.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                data-testid="switch-app-mode-btn"
                onClick={() => openModeSwitchModal(isPersonal ? 'official' : 'personal')}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-2xl glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-800 dark:text-white text-xs font-bold cursor-pointer active:scale-[0.985]"
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span>
                  Switch to {isPersonal ? 'Official / Business' : 'Personal'} Mode
                </span>
              </button>
            </div>
          </div>

          {/* Conditional Company Information Card (Official Mode Only) */}
          {!isPersonal && (
            <div
              data-testid="settings-company-info-card"
              className="glass-panel rounded-[24px] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-teal-600/12 border border-teal-500/25 text-[#0F766E] dark:text-[#2DD4BF] flex items-center justify-center flex-shrink-0">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Company Information
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {settings.companyInfo?.companyName || 'Not configured'}
                    </h3>
                  </div>
                </div>

                {!isEditingCompany && (
                  <button
                    type="button"
                    data-testid="edit-company-info-btn"
                    onClick={() => {
                      setCompanyError(null);
                      setIsEditingCompany(true);
                    }}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer active:scale-[0.985]"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit Company Details</span>
                  </button>
                )}
              </div>

              {!isEditingCompany ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-3 border-t border-slate-200/60 dark:border-white/10">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Address</span>
                    <span className="text-slate-800 dark:text-slate-200 font-medium">
                      {settings.companyInfo?.address || 'Not specified'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Contact Number</span>
                    <span className="text-slate-800 dark:text-slate-200 font-medium tabular-nums">
                      {settings.companyInfo?.contactNumber || 'Not specified'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Email Address</span>
                    <span className="text-slate-800 dark:text-slate-200 font-medium">
                      {settings.companyInfo?.email || 'Not specified'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">GSTIN</span>
                    <span className="text-slate-800 dark:text-slate-200 font-mono font-semibold">
                      {settings.companyInfo?.gstin || 'Not specified'}
                    </span>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSaveCompanyDetails} className="space-y-3 pt-3 border-t border-slate-200/60 dark:border-white/10">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Company Name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        data-testid="settings-company-name-input"
                        value={companyNameDraft}
                        maxLength={100}
                        onChange={(e) => {
                          setCompanyNameDraft(e.target.value);
                          if (companyError && e.target.value.trim()) setCompanyError(null);
                        }}
                        className="w-full min-h-[40px] glass-input rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        GSTIN (Optional)
                      </label>
                      <input
                        type="text"
                        value={companyGstinDraft}
                        maxLength={20}
                        onChange={(e) => setCompanyGstinDraft(e.target.value.toUpperCase())}
                        className="w-full min-h-[40px] glass-input rounded-xl px-3 py-2 text-xs font-mono uppercase text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Contact Number (Optional)
                      </label>
                      <input
                        type="tel"
                        value={companyPhoneDraft}
                        maxLength={24}
                        onChange={(e) => setCompanyPhoneDraft(e.target.value)}
                        className="w-full min-h-[40px] glass-input rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Email Address (Optional)
                      </label>
                      <input
                        type="email"
                        value={companyEmailDraft}
                        maxLength={80}
                        onChange={(e) => setCompanyEmailDraft(e.target.value)}
                        className="w-full min-h-[40px] glass-input rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Company Address (Optional)
                    </label>
                    <input
                      type="text"
                      value={companyAddressDraft}
                      maxLength={160}
                      onChange={(e) => setCompanyAddressDraft(e.target.value)}
                      className="w-full min-h-[40px] glass-input rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  {companyError && (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{companyError}</p>
                  )}
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingCompany(false);
                        setCompanyError(null);
                      }}
                      className="min-h-[40px] px-4 py-2 glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      data-testid="save-company-info-btn"
                      className="min-h-[40px] px-4 py-2 bg-gradient-to-br from-[#0F766E] to-[#115E59] hover:brightness-105 text-white rounded-xl text-xs font-bold shadow-[0_8px_18px_-6px_rgba(15,118,110,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] cursor-pointer"
                    >
                      Save Company Info
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Financial Year Configuration */}
          <div className="glass-panel rounded-[24px] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl glass-subcard text-slate-700 dark:text-slate-200 flex items-center justify-center flex-shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Financial Year Cycle
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                  {fyLabel} ({rangeLabel})
                </div>
              </div>
            </div>

            <select
              aria-label="Financial Year Start Month"
              data-testid="settings-fy-select"
              value={settings.financialYearStartMonth || 4}
              onChange={(e) => onUpdateFinancialYear(Number(e.target.value))}
              className="min-h-[40px] glass-input rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-white cursor-pointer"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Tab 2: Single-Mode Categories Management */}
      {activeTab === 'categories' && (
        <div className="space-y-6">
          <div className="glass-panel rounded-[24px] p-5">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-3">
              Add New {isPersonal ? 'Personal' : 'Official'} Category
            </h3>
            <form onSubmit={handleAddCategorySubmit} className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                placeholder={
                  isPersonal
                    ? 'Category Name (e.g., Freelance, Dining, Fitness)'
                    : 'Category Name (e.g., Client Reimbursement, Software, Equipment)'
                }
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                className={`flex-1 min-w-[220px] min-h-[40px] glass-input rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 ${
                  isPersonal ? 'focus:ring-[#0A66E5]/50' : 'focus:ring-[#0F766E]/50'
                }`}
                required
              />

              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Transaction:
                </label>
                <select
                  value={newCatTxType}
                  onChange={(e) => setNewCatTxType(e.target.value as TransactionType)}
                  className="min-h-[40px] glass-input rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-medium"
                >
                  <option value="spent">Money Spent</option>
                  <option value="received">Money Received</option>
                </select>
              </div>

              <button
                type="submit"
                className={`min-h-[40px] px-4 py-2 ${accentBtn} text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-[0.985]`}
              >
                <Plus className="w-4 h-4" />
                Add Category
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {categoryGroups.map((group) => {
              const items = categories.filter(
                (c) =>
                  (c.type === activeMode || c.type === 'both') &&
                  c.transactionType === group.txType
              );
              return (
                <div
                  key={`${activeMode}_${group.txType}`}
                  className="glass-panel rounded-[24px] overflow-hidden"
                >
                  <div className={`px-4 py-3.5 border-b flex items-center justify-between ${group.headerClass}`}>
                    <span className="text-xs font-bold">{group.title}</span>
                    <span className={`text-[11px] font-bold tabular-nums ${group.badgeClass}`}>
                      {items.length} Categories
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200/60 dark:divide-white/10 max-h-80 overflow-y-auto">
                    {items.map((cat) => (
                      <div
                        key={cat.id}
                        className="px-4 py-3 flex items-center justify-between hover:bg-white/45 dark:hover:bg-white/[0.04] text-xs"
                      >
                        {editingCatId === cat.id ? (
                          <div className="flex items-center gap-2 flex-1 mr-2">
                            <input
                              type="text"
                              value={editingCatName}
                              onChange={(e) => setEditingCatName(e.target.value)}
                              className={`flex-1 glass-input border ${group.borderClass} rounded-lg px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100`}
                            />
                            <button
                              type="button"
                              onClick={() => handleUpdateCatSubmit(cat.id)}
                              className={`px-2.5 py-1 ${group.buttonClass} rounded-lg text-[11px] font-bold cursor-pointer`}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCatId(null)}
                              className="px-2.5 py-1 glass-subcard text-slate-700 dark:text-slate-200 rounded-lg text-[11px] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {cat.name}
                          </span>
                        )}

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCatId(cat.id);
                              setEditingCatName(cat.name);
                            }}
                            className={`w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 transition-colors cursor-pointer ${
                              isPersonal
                                ? 'hover:text-[#0A66E5] dark:hover:text-[#60A5FA] hover:bg-sky-500/10'
                                : 'hover:text-[#0F766E] dark:hover:text-[#2DD4BF] hover:bg-teal-500/10'
                            }`}
                            title="Rename Category"
                            aria-label={`Rename ${cat.name}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCategory(cat.id)}
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Delete Category"
                            aria-label={`Delete ${cat.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: Database Backup & Restore */}
      {activeTab === 'backup' && (
        <div className="space-y-6">
          {restoreMessage && (
            <div
              className={`p-4 rounded-2xl border text-xs flex items-center gap-3 backdrop-blur-md ${
                restoreMessage.type === 'success'
                  ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-500/12 border-rose-400/35 text-rose-800 dark:text-rose-200'
              }`}
            >
              {restoreMessage.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 flex-shrink-0" />
              )}
              <span>{restoreMessage.text}</span>
            </div>
          )}

          {/* Post-Import Summary Banner */}
          {excelImportResult && (
            <div
              data-testid="excel-import-summary"
              className={`rounded-[24px] border p-4 sm:p-5 space-y-3 backdrop-blur-md ${
                excelImportResult.success
                  ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-950 dark:text-emerald-100'
                  : 'bg-rose-500/10 border-rose-400/35 text-rose-950 dark:text-rose-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold">
                  {excelImportResult.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  )}
                  <span>
                    {excelImportResult.success
                      ? 'Excel Import Completed Successfully (Merge Mode)'
                      : 'Excel Import Rolled Back'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setExcelImportResult(null)}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-white/60 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
                  aria-label="Dismiss import summary"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="glass-subcard rounded-2xl p-3 border-emerald-400/30">
                  <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Imported
                  </div>
                  <div className="text-base font-bold text-emerald-700 dark:text-emerald-400" data-testid="summary-imported-count">
                    {excelImportResult.importedCount}
                  </div>
                </div>
                <div className="glass-subcard rounded-2xl p-3 border-amber-400/30">
                  <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Skipped (Duplicates)
                  </div>
                  <div className="text-base font-bold text-amber-700 dark:text-amber-400" data-testid="summary-skipped-count">
                    {excelImportResult.skippedDuplicatesCount}
                  </div>
                </div>
                <div className="glass-subcard rounded-2xl p-3 border-rose-400/30">
                  <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Rejected (Invalid)
                  </div>
                  <div className="text-base font-bold text-rose-700 dark:text-rose-400" data-testid="summary-rejected-count">
                    {excelImportResult.rejectedInvalidCount}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Excel Import Preview */}
          {excelPreview && (
            <div
              data-testid="excel-import-preview"
              className={`glass-panel-elevated rounded-[24px] border-2 p-5 space-y-4 ${
                isPersonal ? 'border-[#0A66E5]/70' : 'border-[#0F766E]/70'
              }`}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-200/60 dark:border-white/10 pb-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-10 h-10 rounded-2xl border flex items-center justify-center ${
                      isPersonal
                        ? 'bg-sky-500/15 border-sky-400/25 text-[#0A66E5] dark:text-[#60A5FA]'
                        : 'bg-teal-600/12 border-teal-500/25 text-[#0F766E] dark:text-[#2DD4BF]'
                    }`}
                  >
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Excel Import Preview
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      File:{' '}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {excelPreview.fileName}
                      </span>
                      {excelPreview.preview.sheetName ? ` • Sheet: ${excelPreview.preview.sheetName}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setExcelPreview(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer"
                  aria-label="Close Excel preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {!excelPreview.preview.isValidWorkbook ? (
                <div className="p-4 rounded-2xl bg-rose-500/12 border border-rose-400/35 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold">Workbook Validation Failed</div>
                    <p>{excelPreview.preview.workbookError}</p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-2xl glass-subcard">
                      <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                        Total Found
                      </div>
                      <div className="text-base font-bold text-slate-900 dark:text-white" data-testid="preview-total-found">
                        {excelPreview.preview.totalFound}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-sky-500/10 border border-sky-400/25">
                      <div className="text-[10px] font-semibold uppercase text-[#0A66E5] dark:text-[#60A5FA]">
                        Personal
                      </div>
                      <div className="text-base font-bold text-sky-900 dark:text-sky-200" data-testid="preview-personal-count">
                        {excelPreview.preview.personalCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-teal-600/10 border border-teal-500/25">
                      <div className="text-[10px] font-semibold uppercase text-[#0F766E] dark:text-[#2DD4BF]">
                        Official
                      </div>
                      <div className="text-base font-bold text-teal-950 dark:text-teal-200" data-testid="preview-official-count">
                        {excelPreview.preview.officialCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-400/25">
                      <div className="text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                        Money Received
                      </div>
                      <div className="text-base font-bold text-emerald-900 dark:text-emerald-200" data-testid="preview-received-count">
                        {excelPreview.preview.receivedCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-400/25">
                      <div className="text-[10px] font-semibold uppercase text-rose-700 dark:text-rose-400">
                        Money Spent
                      </div>
                      <div className="text-base font-bold text-rose-900 dark:text-rose-200" data-testid="preview-spent-count">
                        {excelPreview.preview.spentCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-emerald-500/12 border border-emerald-400/35">
                      <div className="text-[10px] font-semibold uppercase text-emerald-800 dark:text-emerald-300">
                        New (To Import)
                      </div>
                      <div className="text-base font-bold text-emerald-700 dark:text-emerald-400" data-testid="preview-new-count">
                        {excelPreview.preview.newCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-amber-500/12 border border-amber-400/35">
                      <div className="text-[10px] font-semibold uppercase text-amber-800 dark:text-amber-300">
                        Duplicates (Skipped)
                      </div>
                      <div className="text-base font-bold text-amber-700 dark:text-amber-400" data-testid="preview-duplicate-count">
                        {excelPreview.preview.duplicateCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-rose-500/12 border border-rose-400/35">
                      <div className="text-[10px] font-semibold uppercase text-rose-800 dark:text-rose-300">
                        Invalid Records
                      </div>
                      <div className="text-base font-bold text-rose-700 dark:text-rose-400" data-testid="preview-invalid-count">
                        {excelPreview.preview.invalidCount}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2 ${
                      isPersonal
                        ? 'bg-sky-500/10 border-sky-400/25 text-sky-900 dark:text-sky-200'
                        : 'bg-teal-600/10 border-teal-500/25 text-teal-950 dark:text-teal-200'
                    }`}
                  >
                    <ShieldCheck
                      className={`w-4 h-4 flex-shrink-0 mt-0.5 ${
                        isPersonal
                          ? 'text-[#0A66E5] dark:text-[#60A5FA]'
                          : 'text-[#0F766E] dark:text-[#2DD4BF]'
                      }`}
                    />
                    <span>
                      <strong>Merge Mode Active:</strong> Existing transactions remain untouched. Only the{' '}
                      <strong>{excelPreview.preview.newCount}</strong> new valid record
                      {excelPreview.preview.newCount === 1 ? '' : 's'} will be appended.
                    </span>
                  </div>

                  {excelPreview.preview.invalidRows.length > 0 && (
                    <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3 space-y-2">
                      <div className="text-xs font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                        Invalid Records ({excelPreview.preview.invalidRows.length}) — Will Not Be Imported
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1 text-[11px] text-rose-900 dark:text-rose-200">
                        {excelPreview.preview.invalidRows.map((errRow, idx) => (
                          <div key={`${errRow.rowNumber}_${idx}`} className="glass-subcard px-2.5 py-1.5 rounded-xl border-rose-400/25">
                            <span className="font-bold">Row {errRow.rowNumber}</span> (ID: {errRow.transactionId}): {errRow.reason}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {excelPreview.preview.duplicateRows.length > 0 && (
                    <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 space-y-1.5">
                      <div className="text-xs font-bold text-amber-800 dark:text-amber-300">
                        Duplicate Transaction IDs ({excelPreview.preview.duplicateRows.length}) — Will Be Skipped
                      </div>
                      <div className="max-h-28 overflow-y-auto space-y-1 text-[11px] text-amber-900 dark:text-amber-200">
                        {excelPreview.preview.duplicateRows.slice(0, 10).map((dup, idx) => (
                          <div key={`${dup.transactionId}_${idx}`} className="glass-subcard px-2.5 py-1 rounded-xl border-amber-400/25 tabular-nums">
                            Row {dup.rowNumber} • <span className="font-mono font-semibold">{dup.transactionId}</span> • {formatDisplayDate(dup.date)} • {dup.description}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200/60 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setExcelPreview(null)}
                  className="min-h-[40px] px-4 py-2 glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                {excelPreview.preview.isValidWorkbook && (
                  <button
                    type="button"
                    disabled={excelPreview.preview.newCount === 0}
                    onClick={handleConfirmExcelImport}
                    data-testid="confirm-excel-import-btn"
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      excelPreview.preview.newCount > 0
                        ? 'bg-gradient-to-br from-emerald-600 to-emerald-700 hover:brightness-105 text-white shadow-[0_8px_18px_-6px_rgba(5,150,105,0.42),inset_0_1px_0_rgba(255,255,255,0.28)]'
                        : 'glass-subcard text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Confirm &amp; Import ({excelPreview.preview.newCount} New)
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Local Storage Info Hero Card */}
          <div className="glass-hero rounded-[26px] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-2xl border flex items-center justify-center flex-shrink-0 ${
                    isPersonal
                      ? 'bg-sky-500/15 border-sky-400/25 text-[#0A66E5] dark:text-[#60A5FA]'
                      : 'bg-teal-600/12 border-teal-500/25 text-[#0F766E] dark:text-[#2DD4BF]'
                  }`}
                >
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
                    Data Management &amp; Local Offline Storage
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {settings.appName} • Offline storage &amp; Excel / JSON transfer
                  </p>
                </div>
              </div>
              <span className="glass-subcard px-3 py-1.5 rounded-xl text-[11px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                {modeExpensesCount} active record{modeExpensesCount === 1 ? '' : 's'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="glass-subcard rounded-2xl p-3.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Active Mode</div>
                <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">{modeLabel}</div>
              </div>
              <div className="glass-subcard rounded-2xl p-3.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Currency</div>
                <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {settings.currency} ({settings.currencySymbol})
                </div>
              </div>
              <div className="glass-subcard rounded-2xl p-3.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Financial Cycle</div>
                <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {fyLabel} ({rangeLabel})
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {otherModeCount > 0
                ? `${otherModeCount} archived record${otherModeCount === 1 ? '' : 's'} from ${isPersonal ? 'Official' : 'Personal'} mode remain safely isolated. `
                : ''}
              Export Excel (.xlsx) workbooks or JSON snapshots anytime to transfer or protect your local records offline.
            </p>
          </div>

          {/* Excel Transfer & JSON Backup/Restore Actions */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="glass-panel rounded-[24px] p-5 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-400/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3">
                  <FileSpreadsheet className="w-4.5 h-4.5" />
                </div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">Export Data to Excel</h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                  Download a complete .xlsx workbook with transactions, summaries, categories, and settings.
                </p>
              </div>
              <button
                type="button"
                data-testid="export-excel-backup-btn"
                onClick={async () => {
                  const res = await exportBackupToExcel(
                    expenses,
                    categories,
                    settings,
                    `Expense_Tracker_Backup_${new Date().toISOString().slice(0, 10)}.xlsx`
                  );
                  setRestoreMessage({
                    type: res.success ? 'success' : 'error',
                    text: res.message,
                  });
                }}
                className="mt-4 min-h-[40px] w-full py-2 bg-gradient-to-br from-emerald-600 to-emerald-700 hover:brightness-105 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-[0_8px_18px_-6px_rgba(5,150,105,0.42),inset_0_1px_0_rgba(255,255,255,0.28)] cursor-pointer active:scale-[0.985]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Excel (.xlsx)
              </button>
            </div>

            <div className="glass-panel rounded-[24px] p-5 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-2xl bg-teal-500/15 border border-teal-400/25 text-teal-600 dark:text-teal-400 flex items-center justify-center mb-3">
                  <Upload className="w-4.5 h-4.5" />
                </div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">Import Data from Excel</h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                  Import a .xlsx workbook safely. Validates rows and merges new records without duplicates.
                </p>
              </div>
              <label className="mt-4 min-h-[40px] w-full py-2 bg-gradient-to-br from-teal-600 to-teal-700 hover:brightness-105 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-[0_8px_18px_-6px_rgba(13,148,136,0.42),inset_0_1px_0_rgba(255,255,255,0.28)] cursor-pointer text-center active:scale-[0.985]">
                <Upload className="w-3.5 h-3.5" />
                Import Excel (.xlsx)
                <input
                  type="file"
                  data-testid="import-excel-input"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={handleExcelFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="glass-panel rounded-[24px] p-5 flex flex-col justify-between">
              <div>
                <div
                  className={`w-10 h-10 rounded-2xl border flex items-center justify-center mb-3 ${
                    isPersonal
                      ? 'bg-sky-500/15 border-sky-400/25 text-[#0A66E5] dark:text-[#60A5FA]'
                      : 'bg-teal-600/12 border-teal-500/25 text-[#0F766E] dark:text-[#2DD4BF]'
                  }`}
                >
                  <Download className="w-4.5 h-4.5" />
                </div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">Export Complete JSON</h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                  Download a full offline JSON snapshot containing all stored records, categories, and settings.
                </p>
              </div>
              <button
                type="button"
                onClick={onExportBackup}
                className={`mt-4 min-h-[40px] w-full py-2 ${accentBtn} text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.985]`}
              >
                <Download className="w-3.5 h-3.5" />
                Export Backup (JSON)
              </button>
            </div>

            <div className="glass-panel rounded-[24px] p-5 flex flex-col justify-between">
              <div>
                <div
                  className={`w-10 h-10 rounded-2xl border flex items-center justify-center mb-3 ${
                    isPersonal
                      ? 'bg-amber-500/15 border-amber-400/25 text-[#B45309] dark:text-[#FBBF24]'
                      : 'bg-slate-600/12 dark:bg-slate-500/18 border-slate-500/25 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Upload className="w-4.5 h-4.5" />
                </div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">Restore JSON Backup</h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                  Load a previously exported Expense Tracker JSON backup file to restore your records.
                </p>
              </div>
              <label
                className={`mt-4 min-h-[40px] w-full py-2 hover:brightness-105 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer text-center active:scale-[0.985] ${
                  isPersonal
                    ? 'bg-gradient-to-br from-[#D97706] to-[#B45309] shadow-[0_8px_18px_-6px_rgba(217,119,6,0.45),inset_0_1px_0_rgba(255,255,255,0.3)]'
                    : 'bg-gradient-to-br from-slate-700 to-slate-800 dark:from-slate-600 dark:to-slate-700 shadow-[0_8px_18px_-6px_rgba(15,23,42,0.42),inset_0_1px_0_rgba(255,255,255,0.22)]'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                Select JSON File
                <input
                  type="file"
                  accept=".json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Reset Database Section */}
          <div className="glass-panel rounded-[24px] border-rose-400/35 bg-rose-500/8 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h4 className="text-xs font-bold text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                Reset Database to Factory Defaults
              </h4>
              <p className="text-[11px] text-rose-800/80 dark:text-rose-300/85 mt-0.5">
                Clears all stored transactions and restores default categories.
              </p>
            </div>

            {showResetConfirm ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowResetConfirm(false)}
                  className="min-h-[38px] px-3 py-1.5 glass-subcard text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetDatabase();
                    setShowResetConfirm(false);
                    setRestoreMessage({
                      type: 'success',
                      text: 'Database reset to default settings with an empty transaction register.',
                    });
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 bg-gradient-to-br from-rose-600 to-rose-700 hover:brightness-105 text-white rounded-xl text-xs font-bold shadow-[0_8px_18px_-6px_rgba(225,29,72,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] cursor-pointer"
                >
                  Yes, Reset Everything
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowResetConfirm(true)}
                className="min-h-[38px] px-3.5 py-1.5 glass-subcard border-rose-400/35 text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Reset Database
              </button>
            )}
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal for Switching Operating Mode */}
      {pendingModeSwitch && (
        <div
          data-testid="mode-switch-confirm-modal"
          className="fixed inset-0 z-50 bg-slate-950/50 dark:bg-black/70 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmModeSwitch}
            noValidate
            className="glass-panel-elevated rounded-[26px] max-w-md w-full p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center text-white flex-shrink-0 ${
                    pendingModeSwitch === 'official'
                      ? 'bg-gradient-to-br from-[#0F766E] to-[#115E59] shadow-[0_8px_18px_-6px_rgba(15,118,110,0.5)]'
                      : 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB] shadow-[0_8px_18px_-6px_rgba(10,102,229,0.5)]'
                  }`}
                >
                  <ArrowLeftRight className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                    Switch to {pendingModeSwitch === 'official' ? 'Official / Business' : 'Personal'} Mode?
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    Historical records in both Personal and Official modes remain safely stored and isolated — no entries will be deleted or mixed.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingModeSwitch(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Close mode switch dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pendingModeSwitch === 'official' && (
              <div className="space-y-3 pt-3 border-t border-slate-200/60 dark:border-white/10">
                <div>
                  <label
                    htmlFor="switch-company-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Company Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="switch-company-name"
                    data-testid="switch-company-name-input"
                    type="text"
                    autoFocus
                    maxLength={100}
                    value={switchCompanyName}
                    onChange={(e) => {
                      setSwitchCompanyName(e.target.value);
                      if (switchError && e.target.value.trim()) setSwitchError(null);
                    }}
                    placeholder="Enter registered company name"
                    className="w-full min-h-[40px] glass-input rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/60"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={switchCompanyGstin}
                    maxLength={20}
                    onChange={(e) => setSwitchCompanyGstin(e.target.value.toUpperCase())}
                    placeholder="GSTIN (Optional)"
                    className="w-full min-h-[38px] glass-input rounded-xl px-3 py-1.5 text-xs font-mono uppercase text-slate-900 dark:text-white"
                  />
                  <input
                    type="tel"
                    value={switchCompanyPhone}
                    maxLength={24}
                    onChange={(e) => setSwitchCompanyPhone(e.target.value)}
                    placeholder="Contact Number (Optional)"
                    className="w-full min-h-[38px] glass-input rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {switchError && (
              <p
                data-testid="mode-switch-error"
                role="alert"
                className="text-xs font-medium text-rose-600 dark:text-rose-400"
              >
                {switchError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                data-testid="mode-switch-cancel-btn"
                onClick={() => setPendingModeSwitch(null)}
                className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 glass-subcard hover:bg-white/80 dark:hover:bg-white/10 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="mode-switch-confirm-btn"
                className={`min-h-[40px] px-4 py-1.5 text-xs font-bold text-white rounded-xl cursor-pointer active:scale-[0.985] ${
                  pendingModeSwitch === 'official'
                    ? 'bg-gradient-to-br from-[#0F766E] to-[#115E59] hover:brightness-105 shadow-[0_8px_18px_-6px_rgba(15,118,110,0.45),inset_0_1px_0_rgba(255,255,255,0.28)]'
                    : 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB] hover:brightness-105 shadow-[0_8px_18px_-6px_rgba(10,102,229,0.45),inset_0_1px_0_rgba(255,255,255,0.3)]'
                }`}
              >
                Confirm Switch
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
