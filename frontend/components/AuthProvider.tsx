"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  apiFetch,
  setCachedCsrfToken,
  type PublicUser,
  type SessionResponse,
} from "@/lib/api";

interface AuthContextValue {
  user: PublicUser | null;
  authenticated: boolean;
  loading: boolean;
  proAvailable: boolean;
  refreshSession: () => Promise<void>;
  login: (input: { email: string; password: string }) => Promise<PublicUser>;
  register: (input: {
    name: string;
    email: string;
    password: string;
  }) => Promise<PublicUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [proAvailable, setProAvailable] = useState(false);

  const refreshSession = useCallback(async () => {
    await apiFetch<SessionResponse>("/api/auth/me")
      .then((res) => {
        if (res.csrfToken) setCachedCsrfToken(res.csrfToken);
        setUser(res.authenticated ? res.user : null);
        setProAvailable(Boolean(res.entitlements?.proAvailable));
      })
      .catch(() => {
        setUser(null);
        setProAvailable(false);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(
    async (input: { email: string; password: string }) => {
      const res = await apiFetch<{ user: PublicUser; csrfToken?: string }>(
        "/api/auth/login",
        {
          method: "POST",
          body: input,
        }
      );
      if (res.csrfToken) {
        setCachedCsrfToken(res.csrfToken);
      }
      setUser(res.user);
      setLoading(false);
      return res.user;
    },
    []
  );

  const register = useCallback(
    async (input: { name: string; email: string; password: string }) => {
      const res = await apiFetch<{ user: PublicUser; csrfToken?: string }>(
        "/api/auth/register",
        {
          method: "POST",
          body: input,
        }
      );
      if (res.csrfToken) {
        setCachedCsrfToken(res.csrfToken);
      }
      setUser(res.user);
      setLoading(false);
      return res.user;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      const res = await apiFetch<{ ok: boolean; csrfToken?: string }>(
        "/api/auth/logout",
        {
          method: "POST",
          body: {},
        }
      );
      if (res.csrfToken) {
        setCachedCsrfToken(res.csrfToken);
      }
    } finally {
      setUser(null);
      setLoading(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authenticated: user !== null,
      loading,
      proAvailable,
      refreshSession,
      login,
      register,
      logout,
    }),
    [user, loading, proAvailable, refreshSession, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return ctx;
}
