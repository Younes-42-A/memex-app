import { useCallback, useState } from 'react'
import App from './App'
import { getAccessToken } from './auth'
import LoginPage from './login/login'

export default function AuthGate() {
  const [authenticated, setAuthenticated] = useState(() => Boolean(getAccessToken()))
  const handleAuthenticated = useCallback(() => setAuthenticated(true), [])

  return authenticated
    ? <App />
    : <LoginPage onAuthenticated={handleAuthenticated} />
}
