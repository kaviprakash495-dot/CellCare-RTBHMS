import { useCallback, useEffect, useState } from "react";
import {
  fetchAuthenticatedProfile,
  getStoredToken,
  loginWithEmail,
  logoutSession,
  registerOwnerAccount,
  setStoredToken,
} from "../services/api";
import { AuthContext } from "./authContextValue";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(() => Boolean(getStoredToken()));
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      return;
    }

    let cancelled = false;

    async function verifyToken() {
      try {
        const profile = await fetchAuthenticatedProfile(token);
        if (!cancelled) {
          setAuthError("");
          setUser(profile);
        }
      } catch (err) {
        if (!cancelled) {
          if (err?.status === 401) {
            setStoredToken("");
            setUser(null);
          } else {
            setAuthError(
              err instanceof Error
                ? err.message
                : "Unable to verify authenticated profile"
            );
          }
        }
      } finally {
        if (!cancelled) {
          setAuthLoading(false);
        }
      }
    }

    verifyToken();

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    setAuthError("");
    const result = await loginWithEmail(credentials);
    setStoredToken(result.access_token);
    setUser(result.user);
    return result.user;
  }, []);

  const register = useCallback(async (payload) => {
    setAuthError("");
    const result = await registerOwnerAccount(payload);
    setStoredToken(result.access_token);
    setUser(result.user);
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    const token = getStoredToken();
    try {
      await logoutSession(token);
    } catch {
      // Clear local session even if backend is temporarily unreachable.
    } finally {
      setStoredToken("");
      setUser(null);
      setAuthError("");
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        authError,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
