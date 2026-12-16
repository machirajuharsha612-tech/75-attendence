import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { AuthProvider } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { BunkPlannerPage } from './pages/BunkPlannerPage';
import { DashboardPage } from './pages/DashboardPage';
import { NotesPage } from './pages/NotesPage';
import { RemindersPage } from './pages/RemindersPage';
import { TimetablePage } from './pages/TimetablePage';
import { VaultPage } from './pages/VaultPage';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <DataProvider>
          <BrowserRouter>
            <Layout>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/timetable" element={<TimetablePage />} />
                <Route path="/bunk-planner" element={<BunkPlannerPage />} />
                <Route path="/notes" element={<NotesPage />} />
                <Route path="/reminders" element={<RemindersPage />} />
                <Route path="/vault" element={<VaultPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          </BrowserRouter>
        </DataProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
