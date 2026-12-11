import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  postAuth,
  setAccessTokenFromResult,
  type AuthResult,
  type GoogleLoginRequest,
} from "../auth";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              type: "standard";
              theme: "outline";
              size: "large";
              text: "continue_with";
              shape: "pill";
              width: number;
            },
          ) => void;
        };
      };
    };
  }
}

let googleScriptPromise: Promise<void> | null = null;

function loadGoogleScript() {
  if (window.google) return Promise.resolve();
  if (googleScriptPromise) return googleScriptPromise;

  googleScriptPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    const script = existingScript ?? document.createElement("script");

    if (!existingScript) {
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const handleLoad = () => resolve();
    const handleError = () => reject(new Error("Google sign-in could not be loaded."));
    script.addEventListener("load", handleLoad, { once: true });
    script.addEventListener("error", handleError, { once: true });
  });
  return googleScriptPromise;
}

const LoginPage = () => {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [authStatus, setAuthStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const googleInitialized = useRef(false);
  const googleContainerRef = useRef<HTMLDivElement>(null);

  const isSignUp = mode === "signup";

  const completeSignIn = (result: AuthResult) => {
    setAccessTokenFromResult(result);
    window.location.assign("/");
  };

  useEffect(() => {
    if (googleInitialized.current) return;
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
    if (!clientId) {
      setAuthStatus("Google sign-in is not configured.");
      return;
    }

    let cancelled = false;
    loadGoogleScript()
      .then(() => {
        if (cancelled || googleInitialized.current || !window.google || !googleContainerRef.current) return;
        googleInitialized.current = true;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (response) => {
            setLoading(true);
            setAuthStatus("");
            try {
              const result = await postAuth<AuthResult, GoogleLoginRequest>(
                "/api/auth/google",
                { idToken: response.credential },
              );
              completeSignIn(result);
            } catch (error) {
              setAuthStatus(error instanceof Error ? error.message : "Google sign-in failed.");
            } finally {
              setLoading(false);
            }
          },
        });
        window.google.accounts.id.renderButton(googleContainerRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "continue_with",
          shape: "pill",
          width: 300,
        });
      })
      .catch((error: unknown) => {
        if (!cancelled) setAuthStatus(error instanceof Error ? error.message : "Google sign-in could not be loaded.");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const switchMode = (nextMode: "login" | "signup") => {
    setMode(nextMode);
    setAuthStatus("");
    setPasswordError("");
  };

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    if (isSignUp && confirmPassword) {
      setPasswordError(confirmPassword !== value ? "Passwords do not match." : "");
    }
  };

  const handleConfirmPasswordChange = (value: string) => {
    setConfirmPassword(value);
    const message = value && value !== password ? "Passwords do not match." : "";
    setPasswordError(message);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthStatus("");

    if (isSignUp && password !== confirmPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const result = isSignUp
        ? await postAuth<AuthResult>("/api/auth/register", {
            fullName,
            username,
            email,
            password,
          })
        : await postAuth<AuthResult>("/api/auth/login", { email, password });
      completeSignIn(result);
    } catch (error) {
      setAuthStatus(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main>
      <div className="container">
        <section className="brand-block" aria-labelledby="page-title">
          <div className="eyebrow">Memex</div>
          <h1 id="page-title">
            Welcome to <span className="highlight">Memex</span>
          </h1>
          <p className="intro">
            Build your own personal knowledge space and keep your notes, ideas, and important information organized in one place.
          </p>
          <div className="note">Can you fill in the blanks?</div>
        </section>

        <section className="form-card" aria-labelledby="login-title">
          <div className="auth-heading">
            <div className="auth-mode-switch" role="group" aria-label="Choose an account action">
              <button
                type="button"
                className={`auth-mode-button${!isSignUp ? " is-active" : ""}`}
                data-mode="login"
                aria-pressed={!isSignUp}
                onClick={() => switchMode("login")}
              >
                Log in
              </button>
              <button
                type="button"
                className={`auth-mode-button${isSignUp ? " is-active" : ""}`}
                data-mode="signup"
                aria-pressed={isSignUp}
                onClick={() => switchMode("signup")}
              >
                Create account
              </button>
            </div>
            <h2 id="login-title">{isSignUp ? "Create your account" : "Welcome back"}</h2>
            <p className="auth-subtitle" id="auth-subtitle">
              {isSignUp
                ? "Start building your personal knowledge space."
                : "Log in to continue to your personal knowledge space."}
            </p>
          </div>

          <form method="post" id="auth-form" onSubmit={handleSubmit}>
            <div className="google-auth">
              <div id="google-signin-button" ref={googleContainerRef} aria-label="Continue with Google"></div>
              <div className="auth-divider" aria-hidden="true">
                <span>or</span>
              </div>
            </div>

            {isSignUp && (
              <>
                <div className="signup-field">
                  <label htmlFor="full-name">Full name</label>
                  <input
                    type="text"
                    id="full-name"
                    name="fullName"
                    placeholder="How should we call you?"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                  />
                </div>

                <div className="signup-field">
                  <label htmlFor="username">Username</label>
                  <input
                    type="text"
                    id="username"
                    name="username"
                    placeholder="Enter your username"
                    autoComplete="username"
                    required
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                  />
                </div>
              </>
            )}

            <div className={isSignUp ? "signup-field" : "login-field"}>
              <label htmlFor="email">Email address</label>
              <input
                type="email"
                id="email"
                name="email"
                placeholder="Enter your email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>

            <div className={isSignUp ? "signup-field" : "login-field"}>
              <label htmlFor={isSignUp ? "new-password" : "password"}>
                {isSignUp ? "Create a password" : "Password"}
              </label>
              <input
                type="password"
                id={isSignUp ? "new-password" : "password"}
                name={isSignUp ? "newPassword" : "password"}
                placeholder={isSignUp ? "At least 8 characters" : "Enter your password"}
                autoComplete={isSignUp ? "new-password" : "current-password"}
                minLength={isSignUp ? 8 : undefined}
                required
                value={password}
                onChange={(event) => handlePasswordChange(event.target.value)}
              />
            </div>

            {isSignUp && (
              <div className="signup-field">
                <label htmlFor="confirm-password">Confirm password</label>
                <input
                  type="password"
                  id="confirm-password"
                  name="confirmPassword"
                  placeholder="Enter your password again"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(event) => {
                    event.currentTarget.setCustomValidity(
                      event.currentTarget.value && event.currentTarget.value !== password
                        ? "Passwords do not match."
                        : "",
                    );
                    handleConfirmPasswordChange(event.target.value);
                  }}
                  aria-invalid={Boolean(passwordError)}
                />
                {passwordError && <p className="field-error">{passwordError}</p>}
              </div>
            )}

            {!isSignUp && (
              <div className="row login-field">
                <label>
                  {/* TODO: Connect this checkbox only after the backend defines remember-me behavior. */}
                  <input type="checkbox" name="remember" /> Remember me
                </label>
                {/* TODO: Implement forgot-password when the backend provides this flow. */}
                <button type="button" className="forgot-link">
                  Forgot password?
                </button>
              </div>
            )}

            {authStatus && (
              <p className="auth-status" id="auth-status" role="status" aria-live="polite">
                {authStatus}
              </p>
            )}
            <button type="submit" className="submit-button" disabled={loading}>
              {loading ? "PLEASE WAIT..." : isSignUp ? "CREATE ACCOUNT" : "LOG IN"}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
};

export default LoginPage;
