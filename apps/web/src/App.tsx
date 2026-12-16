import { Check } from './pages/Check'
import { Home } from './pages/Home'

export function App() {
  return window.location.pathname === '/check' ? <Check /> : <Home />
}
