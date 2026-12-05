# Expense Tracker – Windows & Android Application
### Personal & Official Expense Tracker (Offline Software)

**Expense Tracker** is a lightweight, fast, completely offline application to record, monitor, categorize, and analyze daily personal and official income and expenditures.

---

## Key Highlights

- **100% Offline & Private**: Works completely without internet connection. No login, cloud storage, online database, or API integrations.
- **SQLite Local Storage**: Database is automatically initialized and securely maintained on your Windows PC in the user application data directory (`%APPDATA%`), ensuring data remains intact across app updates.
- **5 Integrated Sections**:
  1. **Dashboard**: Live metrics, period filters, monthly trends, personal vs. official split, category and payment mode distribution.
  2. **Add Expense**: Rapid data entry (< 30 seconds), reimbursement status & outstanding balance calculations, vendor and project tagging.
  3. **Expense Register**: Searchable, multi-filtered ledger with sorting, full detail view, row actions, and instant exports.
  4. **Reports & Analysis**: 8 specialized reports (Daily, Monthly, Personal, Official, Category-wise, Project-wise, Payment Mode, Reimbursement Pending) with Excel (.xlsx), CSV, and PDF print exports.
  5. **Settings & Backup**: Full database JSON backup & restore, master categories & payment modes management, project directory, and Excel bulk export.
- **Indian Rupee Formatting**: Full native Lakhs & Crores formatting (`₹1,25,000.00`).
- **Official Reimbursement Tracking**: Auto-computes claim settlements, partial receipts, and pending reimbursement balances.

---

## Windows Installation & Build Instructions

### 1. Prerequisites
- **Node.js** (v18.0.0 or higher recommended, includes npm).
- Windows 10 or Windows 11 (64-bit).

### 2. Install Dependencies
Open PowerShell or Command Prompt in the project folder and run:
```bash
npm install
```

### 3. Run in Development Mode
To start the React frontend and Electron desktop window simultaneously:
```bash
# Terminal 1: Start local UI server
npm run dev

# Terminal 2: Start Electron desktop app
npm run electron:dev
```
*(You can also use the web view directly by browsing to `http://localhost:3000`)*

### 4. Build the Windows Installer (`ExpenseTracker-Setup.exe`)
To package the offline Windows `.exe` installer using Electron Builder:
```bash
npm run dist:win
```
The resulting installer will be generated in:
```text
dist-electron\ExpenseTracker-Setup.exe
```

When you run `ExpenseTracker-Setup.exe` on Windows:
1. It installs the application with standard NSIS setup options.
2. It creates an entry in your **Windows Start Menu**.
3. It creates a **Desktop Shortcut**.
4. It launches directly as a standalone desktop window without requiring any web browser.

---

## Android Phone Installation & `.apk` Build (OnePlus 12R)

### Option A: Instant Offline App on OnePlus 12R (No PC Required)
Expense Tracker is a full **Progressive Web App (PWA)** with an offline service worker and mobile navigation:
1. Open the app URL in **Google Chrome** on your OnePlus 12R.
2. Tap **Install App** in the top bar (or Chrome menu **⋮ → Add to Home screen → Install**).
3. It installs onto your OnePlus home screen and app drawer and runs completely offline.

### Option B: Build an `.apk` File Using Capacitor & Android Studio
This project includes a pre-configured **Capacitor Android** setup (`capacitor.config.ts` and `android/`):
1. Install **Android Studio** and **JDK 17+** on your PC.
2. Build the web assets and sync to the Android project:
   ```bash
   npm install
   npm run android:sync
   ```
3. Generate the APK:
   - **Via Android Studio**: Run `npm run android:open`, then select **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
   - **Via Command Line** (inside `android/`):
     ```bash
     cd android
     ./gradlew assembleDebug
     ```
4. Copy `android/app/build/outputs/apk/debug/app-debug.apk` to your OnePlus 12R and tap it to install (enable *Install unknown apps* if prompted).

---

## Local Database Storage Details

- **Database Location**:
  ```text
  %APPDATA%\ExpenseManager\database\expense_manager.db
  ```
  *(Full path example: `C:\Users\<YourUsername>\AppData\Roaming\ExpenseManager\database\expense_manager.db`)*

- **Persistence & Update Safety**:
  The database is deliberately stored in the Windows User Profile (`%APPDATA%`) rather than the `Program Files` install directory. Therefore, installing new versions or updating the software will **never overwrite or erase your existing expenses**.

- **Automatic Database Creation**:
  On first launch, Expense Tracker detects if a database exists. If not, it automatically provisions all tables, seeds default categories (Personal & Official), sets standard Indian payment modes, and establishes your local financial registry.

---

## Database Backup & Restore

### Backing Up Data:
1. Open **Settings & Backup** from the left navigation sidebar.
2. Select the **Database Backup & Restore** tab.
3. Click **Export Complete Database (JSON)**.
4. Save the `.json` file to your preferred external drive, Documents folder, or USB stick.

### Restoring a Backup:
1. Under **Settings & Backup** > **Database Backup & Restore**, click **Select Backup File**.
2. Choose your saved `.json` backup file.
3. The application will validate the file structure, restore all historical expenses, categories, payment modes, and projects, and confirm with the total number of records restored.

### Exporting to Microsoft Excel:
- Click **Export All Records to Excel** in Settings to generate a clean, formatted `.xlsx` workbook of your entire financial register.

---

## Technical Stack

- **UI Framework**: React 19, TypeScript
- **Bundler**: Vite 8
- **Desktop Runtime**: Electron
- **Packaging**: Electron Builder (NSIS Windows Target)
- **Styling**: Tailwind CSS
- **Icons**: Lucide React
- **Spreadsheet Generation**: SheetJS (XLSX)
