import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AppShell } from "./app/AppShell";
import { ToastProvider } from "./components/ui/Toast";
import { ConciergePage } from "./features/concierge/ConciergePage";
import { DashboardPage } from "./features/dashboard/DashboardPage";
import { DiscoverPage } from "./features/discover/DiscoverPage";
import { IdentifyPage } from "./features/identify/IdentifyPage";
import { SettingsPage } from "./features/settings/SettingsPage";
import { MovieDetailPage } from "./features/vault/MovieDetailPage";
import { VaultPage } from "./features/vault/VaultPage";
import { WatchlistPage } from "./features/watchlist/WatchlistPage";

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <AppShell>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/concierge" element={<ConciergePage />} />
            <Route path="/concierge/:id" element={<ConciergePage />} />
            <Route path="/identify" element={<IdentifyPage />} />
            <Route path="/discover" element={<DiscoverPage />} />
            <Route path="/vault" element={<VaultPage />} />
            <Route path="/vault/:id" element={<MovieDetailPage />} />
            <Route path="/watchlist" element={<WatchlistPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
        </AppShell>
      </BrowserRouter>
    </ToastProvider>
  );
}