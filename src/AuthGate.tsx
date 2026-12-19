import { useCallback, useState } from 'react'
import App from './App'
import { getAccessToken, setAccessToken } from './auth'
import LoginPage from './login/login'

function hasTemporaryDevAccess() {
  if (!import.meta.env.DEV) return false
  return new URLSearchParams(window.location.search).get('dev_bypass') === 'true'
}

export default function AuthGate() {
  const [authenticated, setAuthenticated] = useState(() => {
    if (hasTemporaryDevAccess()) {
      setAccessToken('dev-bypass-token')
      return true
    }
    return Boolean(getAccessToken())
  })
  const handleAuthenticated = useCallback(() => setAuthenticated(true), [])

  return authenticated
    ? <App />
    : <LoginPage onAuthenticated={handleAuthenticated} />
}
