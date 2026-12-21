import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { EntryGate } from './onboarding/EntryGate'
import { AppShell } from './components/AppShell'
import { Admin } from './pages/Admin'
import { AdminOnly } from './pages/AdminOnly'
import { Check } from './pages/Check'
import { Home } from './pages/Home'
import { Me } from './pages/Me'
import { Shelf } from './pages/Shelf'
import { t } from './i18n'

export function App() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }))
  return (
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Routes>
          <Route path="/check" element={<Check />} />
          <Route element={<EntryGate />}>
            <Route element={<AppShell />}>
              <Route path="/" element={<Home />} />
              <Route path="/shelf" element={<Shelf />} />
              {/* 상세 화면은 다음 작업에서 */}
              <Route path="/books/:id" element={<main className="p-4">{t('book.placeholder')}</main>} />
              <Route path="/me" element={<Me />} />
            </Route>
            <Route element={<AdminOnly />}>
              <Route path="/admin" element={<Admin />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
