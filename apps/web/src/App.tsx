import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { EntryGate } from './onboarding/EntryGate'
import { Admin } from './pages/Admin'
import { AdminOnly } from './pages/AdminOnly'
import { Check } from './pages/Check'
import { Home } from './pages/Home'
import { Me } from './pages/Me'

export function App() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }))
  return (
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Routes>
          <Route path="/check" element={<Check />} />
          <Route element={<EntryGate />}>
            <Route path="/" element={<Home />} />
            <Route path="/me" element={<Me />} />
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
