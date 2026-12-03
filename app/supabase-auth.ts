"use client";

import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_KEY } from "@/lib/supabase-project";

let client: ReturnType<typeof createClient> | undefined;
let returningToProfile = false;
let returnError = "";

function getClient() {
  if (client) return client;
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("O acesso por e-mail ainda não está disponível.");
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  returningToProfile = url.searchParams.get("acesso") === "perfil" || hash.has("access_token") || hash.has("error_description");
  if (hash.has("error") || url.searchParams.has("error")) {
    returnError = "Este link de acesso expirou ou já foi usado. Solicite outro abaixo.";
  }
  client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { flowType: "implicit", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
    global: {
      fetch: (input, init) => {
        const timeout = AbortSignal.timeout(15000);
        return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
      },
    },
  });
  return client;
}

export function loginReturnError() {
  return returnError;
}

export async function sendMagicLink(email: string) {
  returnError = "";
  const redirect = new URL("/", window.location.origin);
  redirect.searchParams.set("acesso", "perfil");
  const { error } = await getClient().auth.signInWithOtp({
    email, options: { emailRedirectTo: redirect.href },
  });
  if (!error) return;
  if (error.status === 429) throw new Error("Foram feitas várias solicitações. Aguarde um minuto e tente novamente.");
  if (error.code === "email_address_invalid") throw new Error("Confira o endereço de e-mail e tente novamente.");
  if (error.code === "email_address_not_authorized" || (error.status ?? 0) >= 500) {
    throw new Error("O serviço de e-mail não conseguiu enviar o link. Tente novamente mais tarde.");
  }
  throw new Error("Não foi possível solicitar o link. Confira sua conexão e tente novamente.");
}

export function onSessionChange(refresh: () => void) {
  if (!SUPABASE_URL || !SUPABASE_KEY) return () => {};
  let active = true;
  let lastUser: string | null | undefined;
  const { data: { subscription } } = getClient().auth.onAuthStateChange((_event, session) => {
    const userId = session?.user.id ?? null;
    if (userId === lastUser && !returningToProfile) return;
    lastUser = userId;
    // O SDK mantém o bloqueio de autenticação durante este callback.
    window.setTimeout(() => {
      if (!active) return;
      if (returningToProfile) {
        returningToProfile = false;
        const url = new URL(window.location.href);
        for (const key of ["acesso", "error", "error_code", "error_description"]) url.searchParams.delete(key);
        url.hash = "meu-perfil";
        window.history.replaceState(window.history.state, "", url);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }
      refresh();
    }, 0);
  });
  return () => { active = false; subscription.unsubscribe(); };
}

export async function signOut() {
  const { error } = await getClient().auth.signOut({ scope: "local" });
  if (error) throw new Error("Não foi possível sair da conta. Tente novamente.");
}

export async function authenticatedFetch(path: string, init: RequestInit = {}) {
  const url = new URL(path, window.location.origin);
  if (url.origin !== window.location.origin || !["/api/members", "/api/foto"].includes(url.pathname) || url.username || url.password) {
    throw new Error("Endereço da API da comunidade inválido.");
  }
  const headers = new Headers(init.headers);
  headers.delete("Authorization");
  if (SUPABASE_URL && SUPABASE_KEY) {
    const { data } = await getClient().auth.getSession();
    if (data.session) headers.set("Authorization", `Bearer ${data.session.access_token}`);
  }
  return fetch(url, { ...init, headers, redirect: "error" });
}
