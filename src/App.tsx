import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, HashRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import AppLayout from "@/components/AppLayout";
import DashboardPage from "@/pages/DashboardPage";
import SuppliersPage from "@/pages/SuppliersPage";
import CustomersPage from "@/pages/CustomersPage";
import InventoryPage from "@/pages/InventoryPage";
import PurchaseInvoicePage from "@/pages/PurchaseInvoicePage";
import SalesInvoicePage from "@/pages/SalesInvoicePage";
import PaymentsPage from "@/pages/PaymentsPage";
import WalletPage from "@/pages/WalletPage";
import InvoicesPage from "@/pages/InvoicesPage";
import CustomerStatementPage from "@/pages/CustomerStatementPage";
import SupplierStatementPage from "@/pages/SupplierStatementPage";
import PersonalAccountsPage from "@/pages/PersonalAccountsPage";
import PersonStatementPage from "@/pages/PersonStatementPage";
import ExpensesPage from "@/pages/ExpensesPage";
import ProfitReportPage from "@/pages/ProfitReportPage";
import SettingsPage from "./pages/SettingsPage";
import QuotationPage from "@/pages/QuotationPage";
import SalesReturnPage from "@/pages/SalesReturnPage";
import PurchaseReturnPage from "@/pages/PurchaseReturnPage";
import NotFound from "@/pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner position="top-center" dir="rtl" />
      <HashRouter>
        <AppLayout>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/suppliers" element={<SuppliersPage />} />
            <Route path="/suppliers/:id/statement" element={<SupplierStatementPage />} />
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/customers/:id/statement" element={<CustomerStatementPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/purchase-invoice" element={<PurchaseInvoicePage />} />
            <Route path="/sales-invoice" element={<SalesInvoicePage />} />
            <Route path="/payments" element={<PaymentsPage />} />
            <Route path="/wallet" element={<WalletPage />} />
            <Route path="/invoices" element={<InvoicesPage />} />
            <Route path="/personal-accounts" element={<PersonalAccountsPage />} />
            <Route path="/personal-accounts/:id/statement" element={<PersonStatementPage />} />
            <Route path="/expenses" element={<ExpensesPage />} />
            <Route path="/profit-report" element={<ProfitReportPage />} />
            <Route path="/quotations" element={<QuotationPage />} />
            <Route path="/sales-return" element={<SalesReturnPage />} />
            <Route path="/purchase-return" element={<PurchaseReturnPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AppLayout>
      </HashRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
