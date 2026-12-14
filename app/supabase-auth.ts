"use client";

import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_KEY } from "@/lib/supabase-project";

let client: ReturnType<typeof createClient> | undefined;
let returningToProfile = false;
let returnError = "";
let googleSettings: { expiresAt: number; enabled: Promise<boolean> } | undefined;

export const profileChangedEvent = "mangaba:profile-changed";

export function googleLoginEnabled(): Promise<boolean> {
  if (!SUPABASE_URL || !SUPABASE_KEY) return Promise.resolve(false);
  if (googleSettings && Date.now() < googleSettings.expiresAt) return googleSettings.enabled;
  const enabled = fetch(`${SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: SUPABASE_KEY }, signal: AbortSignal.timeout(5000), cache: "no-store",
  }).then(async response => response.ok && (await response.json()).external?.google === true).catch(() => false);
  googleSettings = { enabled, expiresAt: Date.now() + 60000 };
  return enabled;
}

function getClient() {
  if (client) return client;
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("O acesso ao perfil ainda não está disponível.");
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  returningToProfile = url.searchParams.get("acesso") === "perfil" || hash.has("access_token") || hash.has("error_description");
  if (hash.has("error") || url.searchParams.has("error")) {
    const code = hash.get("error_code") || url.searchParams.get("error_code");
    returnError = code === "otp_expired"
      ? "Este link de acesso expirou ou já foi usado. Solicite outro abaixo."
      : "O acesso não foi concluído. Escolha como deseja entrar e tente novamente.";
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

function profileRedirect() {
  const redirect = new URL("/", window.location.origin);
  redirect.searchParams.set("acesso", "perfil");
  const back = new URLSearchParams(window.location.search).get("voltar");
  if (back === "projetos" || back === "rosto" || back === "enviar") redirect.searchParams.set("voltar", back);
  return redirect.href;
}

export async function signInWithGoogle() {
  returnError = "";
  const { error } = await getClient().auth.signInWithOAuth({
    provider: "google", options: { redirectTo: profileRedirect() },
  });
  if (error) throw new Error("Não foi possível iniciar o acesso com o Google. Tente novamente.");
}

export class EmailCooldownError extends Error {
  readonly seconds: number;

  constructor(seconds: number) {
    super("Um link já foi solicitado para este e-mail. Aguarde para pedir outro.");
    this.seconds = seconds;
  }
}

export async function sendMagicLink(email: string) {
  returnError = "";
  const { error } = await getClient().auth.signInWithOtp({
    email, options: { emailRedirectTo: profileRedirect() },
  });
  if (!error) return;
  if (error.code === "over_email_send_rate_limit") {
    const delay = error.message.match(/after (\d+) seconds?\b/i);
    if (delay) throw new EmailCooldownError(Number(delay[1]));
    throw new Error("O limite de envio de e-mails foi atingido. Tente novamente mais tarde.");
  }
  if (error.code === "over_request_rate_limit") {
    throw new Error("Houve muitas solicitações de acesso a partir da sua rede. Aguarde alguns minutos antes de tentar novamente.");
  }
  if (error.status === 429) throw new Error("O acesso por e-mail está temporariamente limitado. Tente novamente mais tarde.");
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

export async function memberHeaders() {
  const headers = new Headers();
  if (SUPABASE_URL && SUPABASE_KEY) {
    const { data } = await getClient().auth.getSession();
    if (data.session) headers.set("Authorization", `Bearer ${data.session.access_token}`);
  }
  return headers;
}

export async function authenticatedFetch(path: string, init: RequestInit = {}) {
  const url = new URL(path, window.location.origin);
  if (url.origin !== window.location.origin || !["/api/members", "/api/foto", "/api/foto/upload", "/api/showcase",
    "/api/showcase/office", "/api/showcase/video", "/api/rosto", "/api/rosto/personagem"].includes(url.pathname) || url.username || url.password) {
    throw new Error("Endereço da API da comunidade inválido.");
  }
  const headers = new Headers(init.headers);
  headers.delete("Authorization");
  for (const [key, value] of await memberHeaders()) headers.set(key, value);
  return fetch(url, { ...init, headers, redirect: "error" });
}
