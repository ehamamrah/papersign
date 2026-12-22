"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { User } from "@/entities/user";
import { ApiError, getToken, setToken, setUnauthorizedHandler } from "@/shared/api";
import { authApi } from "./api";
import type { SetupRequest } from "./types";

type Status = "loading" | "authenticated" | "anonymous";

/** Why the last session ended, which decides where RequireAuth sends the user. */
type SessionEnd = "signed-out" | "expired";

interface AuthContextValue {
  status: Status;
  /** null while signed in, or when there was no session to begin with */
  ended: SessionEnd | null;
  user: User | null;
  /** null while unknown (request in flight or failed) */
  needsSetup: boolean | null;
  isAdmin: boolean;
  login: (email: string, password: string) => Promise<User>;
  setup: (body: SetupRequest) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>("loading");
  const [ended, setEnded] = useState<SessionEnd | null>(null);
  const [user, setUserState] = useState<User | null>(null);
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const booted = useRef(false);

  const clearSession = useCallback(
    (reason: SessionEnd | null) => {
      setToken(null);
      setUserState(null);
      setEnded(reason);
      setStatus("anonymous");
      qc.clear();
    },
    [qc],
  );

  // Boot: check whether the instance needs setup, and restore the session from localStorage.
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    authApi
      .setupStatus()
      .then((s) => setNeedsSetup(s.needs_setup))
      .catch(() => setNeedsSetup(null));
    const restore: Promise<User | null> = getToken() ? authApi.me() : Promise.resolve(null);
    restore
      .then((u) => {
        setUserState(u);
        setStatus(u ? "authenticated" : "anonymous");
      })
      .catch((e) => clearSession(e instanceof ApiError && e.status === 401 ? "expired" : null));
  }, [clearSession]);

  // Any authenticated request answering 401 ends the session. RequireAuth then redirects to /login.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (getToken()) clearSession("expired");
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await authApi.login({ email, password });
    setToken(res.token);
    setUserState(res.user);
    setEnded(null);
    setStatus("authenticated");
    return res.user;
  }, []);

  const setup = useCallback(async (body: SetupRequest) => {
    const res = await authApi.setup(body);
    setToken(res.token);
    setUserState(res.user);
    setNeedsSetup(false);
    setEnded(null);
    setStatus("authenticated");
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      /* token may already be invalid */
    }
    clearSession("signed-out");
  }, [clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      ended,
      user,
      needsSetup,
      isAdmin: user?.role === "admin",
      login,
      setup,
      logout,
      setUser: setUserState,
    }),
    [status, ended, user, needsSetup, login, setup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
