import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { EntryGate } from './onboarding/EntryGate'
import { AppShell } from './components/AppShell'
import { Admin } from './pages/Admin'
import { AdminOnly } from './pages/AdminOnly'
import { BookDetail } from './pages/BookDetail'
import { Check } from './pages/Check'
import { Home } from './pages/Home'
import { Me } from './pages/Me'
import { Register } from './pages/Register'
import { Shelf } from './pages/Shelf'
import { Status } from './pages/Status'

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
              <Route path="/status" element={<Status />} />
              <Route path="/register" element={<Register />} />
              <Route path="/books/:id" element={<BookDetail />} />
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
