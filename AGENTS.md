# Fox POS — Codebase Summary

## 1. Overview

- **What it is:** a desktop POS and small-business accounting app with an Arabic, RTL UI. It covers sales and purchase invoices, returns, customers and suppliers (with balances and statements), inventory, a cash wallet, expenses, personal accounts, quotations, a profit report, and undo of the last action.
- **Stack:**
  - **Desktop shell:** Electron 41 (`electron/main.cjs`). It starts the backend in the same process and loads the built frontend.
  - **Backend:** Node.js, Express 5, and SQLite through `better-sqlite3`, which is synchronous. All of it is CommonJS in `backend/`.
  - **Frontend:** React 18, TypeScript, and Vite 5, with shadcn/ui (Radix) and Tailwind. React Query and react-router use a `HashRouter`. The project was scaffolded with Lovable, which is where `lovable-tagger` comes from.
  - **Packaging:** `electron-builder` builds an NSIS installer for Windows into `release/`.

## 2. Architecture & Structure

```
electron/      main.cjs (boots backend + window, IPC: print-to-pdf, restore-database), preload.cjs (exposes electronAPI + API_URL)
backend/       server.js (Express entry), routes/*.js (thin routers) -> controllers/*.js (all business logic + SQL)
  db/          database.js (single shared better-sqlite3 connection), setup.js (CREATE TABLE + ad-hoc ALTER migrations)
src/           React app: App.tsx (routes), pages/*Page.tsx (one per screen), lib/api.ts (typed fetch client), components/ (AppLayout, InvoicePreview, shadcn ui/)
dist/          built frontend (committed)
release/       built installer + win-unpacked (committed, large)
data/, backups/  runtime SQLite DB and backups (committed)
node/          a bundled portable node.exe
test_*.js      ad-hoc backend logic scripts at the repo root
```

- **Backend modules** (`backend/controllers/`):
  - `invoicesController.js`: the core module. It handles sale and purchase invoices and their returns, side effects on balances, inventory and the wallet, debt snapshots, and the return summary.
  - `walletController.js`: a single main wallet (id `1`). `updateBalance()` is the only path for money in and out. It recomputes the balance from `wallet_transactions` and rejects a negative result unless `allow_negative` is set.
  - `paymentsController.js`: collecting from customers and paying suppliers (`payment_source` is `wallet` or `external`).
  - `customersController`, `suppliersController` (with `supplier_products`), `inventoryController`, `expensesController`, `personalAccountsController`, `quotationsController`, `profitController` (per-product profit with returns subtracted), `settingsController`.
  - `actionLogsController.js`: the undo system. It reverses the latest row in `action_logs` that has not been reversed yet.
- **Frontend:** each route in `src/App.tsx` maps to one page in `src/pages/`. Pages call `src/lib/api.ts` (`CustomersAPI`, `InvoicesAPI`, `PaymentsAPI`, …). `src/store/useStore.ts` is an old store based on localStorage and **is not used anywhere** (dead code).

## 3. Core Workflows

**A. App startup**
1. `electron/main.cjs` sets `PORT=3001` and then `require('../backend/server.js')`.
2. `server.js` runs `setupDatabase()` (tables and migrations), mounts `/api/*` routes, and starts a backup timer that runs every 24h.
3. Electron polls `/api/health` (20 tries, 500 ms apart) and then opens the window. Dev mode loads `localhost:8080`; prod loads `dist/index.html`.
4. `preload.cjs` sets `window.API_URL = http://localhost:3001/api`, which `api.ts` uses.

**B. Saving a sale or purchase invoice** (`POST /api/invoices`, `backend/controllers/invoicesController.js:105`)
1. The page builds the items and totals and calls `InvoicesAPI.add`.
2. The controller validates the items and checks that `paid <= total`. It then splits `paid` into `paidCash` and `paidFromCredit`; credit is an advance balance and does not touch the wallet.
3. Inside one DB transaction:
   - It inserts the invoice and its items.
   - **Sale:** adds `paidCash` to the wallet, raises the customer balance by `total - paid`, and deducts inventory (floored at 0).
   - **Purchase:** takes `paidCash` out of the wallet if the source is `wallet`, and raises the supplier balance. **Purchases do not add to inventory.** They link to `supplier_products`, not the `inventory` table.
   - It stores `total_debt_snapshot`, which is the entity's balance after this invoice, and inserts an `action_logs` row for undo.

**C. Returns** (same endpoint, `status = 'مرتجع'` and `originalInvoiceId`)
- **Sale return:** refunds cash from the wallet, reduces the customer balance by `total - refundedCash`, and puts the quantities back into inventory.
- **Purchase return:** deposits the refunded cash into the wallet and reduces the supplier balance. Inventory is not touched.
- `GET /api/invoices/:id/return-summary` gives the maximum quantity that can still be returned for each item.

**D. Undo** (`backend/controllers/actionLogsController.js:27`)
- It takes the newest log entry that has not been reversed, marks the invoice `مرتجع`, restores stock (sales only), reverses the balance by `remaining`, and reverses the wallet by `paid`.

**E. Backup / restore**
- The automatic daily backup uses `db.backup()` and writes to `BACKUP_DIR`.
- Restore is the IPC call `restore-database`. It shows a file picker, takes a safety backup to `backups/fox_pos_pre_restore_*.db`, closes the DB, and replaces `data/fox_pos.db`.

## 4. Key Dependencies

- `better-sqlite3`: the database. It is a native module, so `postinstall` runs `electron-builder install-app-deps` and it is unpacked from the asar.
- `express`, `cors`: the local REST API. `uuid` generates all primary keys (TEXT UUIDs).
- `react`, `react-router-dom` (HashRouter, needed for `file://`), `@tanstack/react-query`.
- `@radix-ui/*` with shadcn components, `tailwindcss`, and `lucide-react` for the UI. `sonner` for RTL toasts. `recharts` for the dashboard and profit charts.
- `react-hook-form` and `zod` for forms. `date-fns` for dates.
- Dev tools: `vitest` with jsdom (only an example test exists), `@playwright/test` (configured, essentially unused), `concurrently` with `wait-on` for `electron:dev`.

## 5. Configuration & Setup

- **Run in development:** `npm install`, then `npm run electron:dev`. This runs Vite on :8080 and Electron, which starts the backend on :3001.
  - To run only the backend: `cd backend && node server.js`.
  - To run the frontend in a browser: `npm run dev`. Vite proxies `/api` to :3001.
- **Build:** `npm run electron:build` runs `vite build` and then `electron-builder`. The output is `release/Fox POS Setup 1.0.0.exe`.
- **Environment variables:**
  - `PORT` (default 3001).
  - `BACKUP_DIR` (the auto backup folder).
  - `DB_PATH` is set by Electron to `userData/database.sqlite` but **is ignored**. `backend/db/database.js` always uses `process.cwd()/data/fox_pos.db`.
- **Schema changes:** add `CREATE TABLE IF NOT EXISTS` or a guarded `ALTER TABLE` inside `backend/db/setup.js`. There is no migration framework. `backend/migrate_snapshots.js` is a one-off backfill.
- **Gotchas:**
  - The DB location depends on the working directory, so the installed app writes into its install folder.
  - `openDevTools()` is always on, including in production.
  - The wallet password defaults to `'123456'` and is stored in plain text.
  - The DB files, `dist/`, `release/` and `node/` are committed to git.
  - Invoice numbers come from `COUNT(*)+1`, so they can repeat after a delete.
