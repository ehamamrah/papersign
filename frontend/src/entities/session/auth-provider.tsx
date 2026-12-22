"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { User } from "@/entities/user";
import { getToken, setToken, setUnauthorizedHandler } from "@/shared/api";
import { authApi } from "./api";
import type { SetupRequest } from "./types";

type Status = "loading" | "authenticated" | "anonymous";

interface AuthContextValue {
  status: Status;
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
  const router = useRouter();
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUserState] = useState<User | null>(null);
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const booted = useRef(false);

  const clearSession = useCallback(() => {
    setToken(null);
    setUserState(null);
    setStatus("anonymous");
    qc.clear();
  }, [qc]);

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
      .catch(() => clearSession());
  }, [clearSession]);

  // Any authenticated request answering 401 ends the session.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (!getToken()) return;
      clearSession();
      const here = window.location.pathname + window.location.search;
      if (!here.startsWith("/login") && !here.startsWith("/sign/")) {
        router.replace(`/login?next=${encodeURIComponent(here)}&expired=1`);
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession, router]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await authApi.login({ email, password });
    setToken(res.token);
    setUserState(res.user);
    setStatus("authenticated");
    return res.user;
  }, []);

  const setup = useCallback(async (body: SetupRequest) => {
    const res = await authApi.setup(body);
    setToken(res.token);
    setUserState(res.user);
    setNeedsSetup(false);
    setStatus("authenticated");
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      /* token may already be invalid */
    }
    clearSession();
    router.replace("/login");
  }, [clearSession, router]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      needsSetup,
      isAdmin: user?.role === "admin",
      login,
      setup,
      logout,
      setUser: setUserState,
    }),
    [status, user, needsSetup, login, setup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Only allow same-origin relative paths as post-login redirects. */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
