import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getReferral } from "./referral";

const AuthContext = createContext(null);
const HINT = "mm_ui=1";
const SIGN_IN = new Set(["/api/auth/login", "/api/auth/register", "/api/auth/forgot-password", "/api/auth/reset-password"]);

export async function api(path, options, onExpired) {
  let response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      ...options,
    });
  } catch {
    throw new Error("Sem conexão. Verifique a internet e tente novamente.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && !SIGN_IN.has(path)) onExpired?.();
    const error = new Error(data?.error || "Não foi possível concluir. Tente novamente.");
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

export function AuthProvider({ children }) {
  const [state, setState] = useState(() =>
    document.cookie.includes(HINT) ? { status: "loading", user: null } : { status: "anonymous", user: null },
  );

  const expire = useCallback(() => setState({ status: "anonymous", user: null }), []);

  useEffect(() => {
    if (state.status !== "loading") return undefined;
    let alive = true;
    api("/api/auth/me", {}, expire)
      .then((data) => {
        if (alive) setState({ status: "authenticated", user: data.user });
      })
      .catch(() => {
        if (alive) setState({ status: "anonymous", user: null });
      });
    return () => {
      alive = false;
    };
  }, [state.status, expire]);

  const accept = useCallback((data) => setState({ status: "authenticated", user: data.user }), []);

  const login = useCallback(
    async (payload) => accept(await api("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }, expire)),
    [accept, expire],
  );

  const register = useCallback(
    async (payload) => {
      const ref = getReferral();
      accept(await api("/api/auth/register", { method: "POST", body: JSON.stringify(ref ? { ...payload, ref } : payload) }, expire));
    },
    [accept, expire],
  );

  const logout = useCallback(async () => {
    try {
      await api("/api/auth/logout", { method: "POST" }, expire);
    } catch {
      setState({ status: "anonymous", user: null });
      throw new Error("Não foi possível sair. Tente novamente.");
    }
    setState({ status: "anonymous", user: null });
  }, [expire]);

  const requestPasswordReset = useCallback((payload) => api("/api/auth/forgot-password", { method: "POST", body: JSON.stringify(payload) }), []);

  const resetPassword = useCallback(async (payload) => {
    const data = await api("/api/auth/reset-password", { method: "POST", body: JSON.stringify(payload) });
    accept(data);
    return data.user;
  }, [accept]);

  const changePassword = useCallback(
    async (payload) => {
      const data = await api("/api/auth/password", { method: "PUT", body: JSON.stringify(payload) }, expire);
      accept(data);
      return data.user;
    },
    [accept, expire],
  );

  const saveProfile = useCallback(
    async (payload) => (await api("/api/auth/profile", { method: "PUT", body: JSON.stringify(payload) }, expire)).user,
    [expire],
  );

  const updateUser = useCallback((user) => setState((current) => ({ ...current, user })), []);

  const value = useMemo(
    () => ({ status: state.status, user: state.user, login, register, logout, saveProfile, updateUser, requestPasswordReset, resetPassword, changePassword }),
    [state, login, register, logout, saveProfile, updateUser, requestPasswordReset, resetPassword, changePassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth precisa estar dentro de AuthProvider");
  return context;
}
