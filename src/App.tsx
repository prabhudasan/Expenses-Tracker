/**
 * Expense Tracker - Personal & Official Single-Mode Finance Application
 * Offline Desktop & Mobile Application
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { CheckCircle2, Info, AlertCircle } from 'lucide-react';
import { Layout, ActiveSection } from './components/Layout.tsx';
import { Dashboard } from './components/Dashboard.tsx';
import { ExpenseForm } from './components/ExpenseForm.tsx';
import { ExpenseRegister } from './components/ExpenseRegister.tsx';
import { Reports } from './components/Reports.tsx';
import { SettingsComponent } from './components/Settings.tsx';
import { ExpenseDetailModal } from './components/ExpenseDetailModal.tsx';
import { WelcomeScreen, OnboardingResult } from './components/WelcomeScreen.tsx';
import { storage, getEffectiveAppMode } from './services/storage.ts';
import {
  Expense,
  Category,
  AppSettings,
  AppMode,
  CompanyInfo,
  TransactionType,
  ThemePreference,
} from './types/index.ts';
import { filterExpensesByAppMode } from './utils/calculations.ts';
import { ExcelImportPreview } from './utils/excelImport.ts';
import { applyThemeToDocument } from './utils/theme.ts';
import { exportBinaryOrTextFile } from './utils/nativeExport.ts';

export default function App() {
  const [activeSection, setActiveSection] = useState<ActiveSection>('dashboard');

  // App Datasets
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [settings, setSettings] = useState<AppSettings>(storage.getSettings());

  // Modal & Edit states
  const [selectedExpenseForDetail, setSelectedExpenseForDetail] = useState<Expense | null>(null);
  const [expenseToEdit, setExpenseToEdit] = useState<Expense | null>(null);

  // Register pre-filters (when drilling down from Dashboard)
  const [registerFilter, setRegisterFilter] = useState<{
    transactionType?: string;
    category?: string;
  } | undefined>();

  // Toast Notification
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  // Reload all datasets from storage
  const refreshData = useCallback(() => {
    setExpenses(storage.getExpenses());
    setCategories(storage.getCategories());
    setSettings(storage.getSettings());
  }, []);

  // Initial database setup & migration
  useEffect(() => {
    storage.initDatabase().then(() => {
      refreshData();
    });

    if (window.electronAPI) {
      window.electronAPI.onMenuExportBackup?.(() => {
        handleExportBackup();
      });
      window.electronAPI.onMenuRestoreBackup?.(() => {
        setActiveSection('settings');
      });
    }
  }, [refreshData]);

  const activeMode: AppMode = getEffectiveAppMode(settings);
  const needsOnboarding =
    !settings.userName?.trim() ||
    !settings.appMode ||
    (settings.appMode === 'official' && !settings.companyInfo?.companyName?.trim());
  const themeMode: AppMode = needsOnboarding ? (settings.appMode ?? 'personal') : activeMode;

  // Apply selected theme (light / dark) & visual mode identity across the entire application
  useEffect(() => {
    applyThemeToDocument(settings.theme, themeMode);
  }, [settings.theme, themeMode]);

  const modeExpenses = useMemo(
    () => filterExpensesByAppMode(expenses, activeMode),
    [expenses, activeMode]
  );

  // Handle Save Transaction (Add or Edit)
  const handleSaveExpense = (
    expenseData: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => {
    const isEdit = !!expenseData.id;
    storage.saveExpense(expenseData);
    refreshData();
    setExpenseToEdit(null);
    showToast(isEdit ? 'Transaction updated successfully.' : 'Transaction recorded successfully.');
  };

  // Handle Delete Transaction
  const handleDeleteExpense = (id: string) => {
    const success = storage.deleteExpense(id);
    if (success) {
      refreshData();
      showToast('Transaction record deleted.', 'info');
    }
  };

  // Handle Edit Transaction navigation
  const handleEditExpense = (expense: Expense) => {
    setExpenseToEdit(expense);
    setActiveSection(expense.transactionType === 'received' ? 'money_received' : 'money_spent');
  };

  // Handle quick category addition from transaction form
  const handleQuickAddCategory = (
    name: string,
    type: 'personal' | 'official',
    transactionType: TransactionType
  ) => {
    const newCat = storage.addCategory(name, type, transactionType);
    refreshData();
    showToast(`Category "${newCat.name}" added.`);
  };

  // Category Actions
  const handleAddCategory = (
    name: string,
    type: 'personal' | 'official' | 'both',
    transactionType: TransactionType
  ) => {
    storage.addCategory(name, type, transactionType);
    refreshData();
    showToast(`Category "${name}" added.`);
  };

  const handleUpdateCategory = (id: string, name: string) => {
    storage.updateCategory(id, name);
    refreshData();
    showToast('Category renamed.');
  };

  const handleDeleteCategory = (id: string) => {
    storage.deleteCategory(id);
    refreshData();
    showToast('Category removed.');
  };

  // Export Full Database Backup (Local JSON)
  const handleExportBackup = () => {
    const dump = storage.createBackupDump();

    if (window.electronAPI?.saveBackupFileDialog) {
      window.electronAPI.saveBackupFileDialog(dump).then((res) => {
        if (!res.canceled) {
          showToast(`Backup exported to ${res.filePath}`);
        }
      });
    } else {
      exportBinaryOrTextFile({
        fileName: `ExpenseTracker_Database_Backup_${new Date().toISOString().slice(0, 10)}.json`,
        mimeType: 'application/json',
        utf8Text: dump,
        shareTitle: 'Expense Tracker – JSON Backup',
        shareText: 'Offline JSON database backup from Expense Tracker',
      }).then((res) => {
        showToast(res.message, !res.success ? 'error' : res.canceled ? 'info' : 'success');
      });
    }
  };

  // Restore Local JSON Backup
  const handleRestoreBackup = (fileContent: string) => {
    storage.createPreRestoreSafetySnapshot();
    const res = storage.restoreBackup(fileContent);
    if (res.success) {
      refreshData();
      const restoredSettings = storage.getSettings();
      applyThemeToDocument(restoredSettings.theme, getEffectiveAppMode(restoredSettings));
      showToast(res.message);
    } else {
      showToast(res.message, 'error');
    }
    return res;
  };

  // Commit validated Excel Import (Merge Mode with Rollback Protection)
  const handleCommitExcelImport = (preview: ExcelImportPreview) => {
    const res = storage.commitExcelImport({
      validNewTransactions: preview.validNewTransactions,
      duplicateCount: preview.duplicateCount,
      invalidCount: preview.invalidCount,
      categoriesToMerge: preview.categoriesToMerge,
    });
    refreshData();
    showToast(res.message, res.success ? 'success' : 'error');
    return res;
  };

  // Toggle Dark Mode from sidebar without affecting any financial data
  const handleToggleDarkMode = (enabled: boolean) => {
    const nextTheme: ThemePreference = enabled ? 'dark' : 'light';
    storage.saveSettings({ theme: nextTheme });
    refreshData();
    applyThemeToDocument(nextTheme, themeMode);
    showToast(enabled ? 'Dark Mode enabled.' : 'Light Mode enabled.', 'info');
  };

  const handleUpdateUserName = (userName: string) => {
    const trimmed = userName.trim();
    if (!trimmed) return;
    storage.saveSettings({ userName: trimmed });
    refreshData();
    showToast('User name updated.');
  };

  const handleUpdateCompanyInfo = (companyInfo: CompanyInfo) => {
    if (!companyInfo.companyName.trim()) return;
    storage.saveSettings({ companyInfo });
    refreshData();
    showToast('Company information updated.');
  };

  const handleUpdateFinancialYear = (financialYearStartMonth: number) => {
    storage.saveSettings({ financialYearStartMonth });
    refreshData();
    showToast('Financial year updated.');
  };

  const handleSwitchAppMode = (nextMode: AppMode, companyInfo?: CompanyInfo) => {
    storage.switchAppMode(nextMode, companyInfo);
    setExpenseToEdit(null);
    setRegisterFilter(undefined);
    refreshData();
    showToast(
      `Switched to ${nextMode === 'personal' ? 'Personal' : 'Official / Business'} mode.`,
      'info'
    );
  };

  const handleCompleteWelcome = (result: OnboardingResult) => {
    storage.saveSettings({
      userName: result.userName,
      appMode: result.appMode,
      financialYearStartMonth: result.financialYearStartMonth,
      ...(result.companyInfo ? { companyInfo: result.companyInfo } : {}),
    });
    refreshData();
  };

  // Reset to Defaults
  const handleResetDatabase = () => {
    storage.resetToDefaults();
    refreshData();
    showToast('Database restored to default structure.', 'info');
  };

  if (needsOnboarding) {
    return (
      <WelcomeScreen
        initialUserName={settings.userName}
        initialMode={settings.appMode}
        initialCompanyInfo={settings.companyInfo}
        initialFinancialYearStartMonth={settings.financialYearStartMonth}
        onComplete={handleCompleteWelcome}
      />
    );
  }

  return (
    <Layout
      activeSection={activeSection}
      onSelectSection={(section) => {
        setExpenseToEdit(null);
        setRegisterFilter(undefined);
        setActiveSection(section);
      }}
      settings={settings}
      activeMode={activeMode}
      onToggleDarkMode={handleToggleDarkMode}
    >
      {/* Toast Notification Alert */}
      {toast && (
        <div
          role="status"
          className="fixed top-[calc(4.5rem+var(--app-safe-top))] md:top-auto md:bottom-6 left-1/2 -translate-x-1/2 md:left-auto md:right-6 md:translate-x-0 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-2xl glass-panel-elevated text-xs font-semibold text-slate-900 dark:text-white max-w-[calc(100vw-2rem)] sm:max-w-md pointer-events-none"
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-500 dark:text-rose-400 flex-shrink-0" />
          ) : toast.type === 'info' ? (
            <Info
              className={`w-4 h-4 flex-shrink-0 ${
                activeMode === 'official'
                  ? 'text-[#0F766E] dark:text-[#2DD4BF]'
                  : 'text-[#0A66E5] dark:text-[#38BDF8]'
              }`}
            />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
          )}
          <span className="leading-snug">{toast.message}</span>
        </div>
      )}

      {/* 1. Dashboard Section */}
      {activeSection === 'dashboard' && (
        <Dashboard
          expenses={modeExpenses}
          settings={settings}
          activeMode={activeMode}
          onNavigateToRegister={(filter) => {
            setRegisterFilter(filter);
            setActiveSection('register');
          }}
          onNavigateToMoneySpent={() => {
            setExpenseToEdit(null);
            setActiveSection('money_spent');
          }}
          onNavigateToMoneyReceived={() => {
            setExpenseToEdit(null);
            setActiveSection('money_received');
          }}
          onSelectExpense={(exp) => setSelectedExpenseForDetail(exp)}
        />
      )}

      {/* 2. Money Spent & 3. Money Received Modules */}
      {(activeSection === 'money_spent' || activeSection === 'money_received') && (
        <ExpenseForm
          key={`${activeSection}-${expenseToEdit?.id || 'new'}`}
          activeMode={activeMode}
          fixedTransactionType={activeSection === 'money_received' ? 'received' : 'spent'}
          entityTitle={
            activeMode === 'official'
              ? settings.companyInfo?.companyName
              : settings.userName
          }
          categories={categories}
          initialExpense={expenseToEdit}
          onSave={handleSaveExpense}
          onCancelEdit={() => setExpenseToEdit(null)}
          onExitToDashboard={() => {
            setExpenseToEdit(null);
            setRegisterFilter(undefined);
            setActiveSection('dashboard');
          }}
          onQuickAddCategory={handleQuickAddCategory}
        />
      )}

      {/* 3. Transaction Register Section */}
      {activeSection === 'register' && (
        <ExpenseRegister
          expenses={modeExpenses}
          categories={categories}
          activeMode={activeMode}
          userName={settings.userName}
          companyInfo={settings.companyInfo}
          onEditExpense={handleEditExpense}
          onDeleteExpense={handleDeleteExpense}
          onViewDetails={(exp) => setSelectedExpenseForDetail(exp)}
          onNotify={showToast}
          initialTransactionTypeFilter={registerFilter?.transactionType}
          initialCategoryFilter={registerFilter?.category}
        />
      )}

      {/* 4. Statements & Reports Section */}
      {activeSection === 'reports' && (
        <Reports
          expenses={modeExpenses}
          categories={categories}
          activeMode={activeMode}
          userName={settings.userName}
          companyInfo={settings.companyInfo}
          onNotify={showToast}
        />
      )}

      {/* 5. Settings & Backup Section */}
      {activeSection === 'settings' && (
        <SettingsComponent
          settings={settings}
          activeMode={activeMode}
          categories={categories}
          expenses={expenses}
          onAddCategory={handleAddCategory}
          onUpdateCategory={handleUpdateCategory}
          onDeleteCategory={handleDeleteCategory}
          onExportBackup={handleExportBackup}
          onRestoreBackup={handleRestoreBackup}
          onCommitExcelImport={handleCommitExcelImport}
          onUpdateUserName={handleUpdateUserName}
          onUpdateCompanyInfo={handleUpdateCompanyInfo}
          onUpdateFinancialYear={handleUpdateFinancialYear}
          onSwitchAppMode={handleSwitchAppMode}
          onResetDatabase={handleResetDatabase}
        />
      )}

      {/* Transaction Detail Modal */}
      <ExpenseDetailModal
        expense={selectedExpenseForDetail}
        onClose={() => setSelectedExpenseForDetail(null)}
        onEdit={(exp) => handleEditExpense(exp)}
      />
    </Layout>
  );
}
