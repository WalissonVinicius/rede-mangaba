"use client";

import { Mail } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { EmailCooldownError, googleLoginEnabled, loginReturnError, sendMagicLink, signInWithGoogle } from "./supabase-auth";
import { ActionButton } from "./site-actions";
import "./profile-form.css";

const resendAfter = new Map<string, number>();

export default function EmailLogin() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [resent, setResent] = useState(false);
  const [sending, setSending] = useState<"email" | "google" | null>(null);
  const [google, setGoogle] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState(loginReturnError);
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const emailKey = email.trim().toLowerCase();
  const retryAt = resendAfter.get(emailKey) ?? 0;
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const counting = remaining > 0;

  useEffect(() => {
    let active = true;
    googleLoginEnabled().then(enabled => { if (active) setGoogle(enabled); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!counting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [counting]);

  function startCooldown(seconds: number) {
    const time = Date.now();
    for (const [address, until] of resendAfter) {
      if (until <= time) resendAfter.delete(address);
    }
    resendAfter.set(emailKey, time + seconds * 1000);
    setNow(time);
  }

  async function openGoogle() {
    if (busy.current) return;
    busy.current = true;
    setSending("google");
    setError("");
    try {
      await signInWithGoogle();
    } catch {
      setError("Não foi possível entrar com o Google. Tente novamente.");
    } finally {
      busy.current = false;
      setSending(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || retryAt > Date.now()) return;
    busy.current = true;
    setError("");
    setResent(false);
    setSending("email");
    try {
      await sendMagicLink(email.trim());
      setResent(sent);
      setSent(true);
      startCooldown(60);
    } catch (cause) {
      if (cause instanceof EmailCooldownError) startCooldown(cause.seconds);
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar o link. Tente novamente.");
    } finally {
      busy.current = false;
      setSending(null);
    }
  }

  return <form className="profile-editor email-login" onSubmit={submit} aria-busy={!!sending}>
    <span className="login-icon" aria-hidden="true"><Mail size={23}/></span>
    {sent ? (
      <div className="email-sent" role="status">
        <strong>{resent ? "Enviamos um novo link" : "Confira seu e-mail"}</strong>
        <p>Abra o link enviado para <b>{email.trim()}</b> para acessar seu perfil. Se precisar, confira a pasta de spam.</p>
      </div>
    ) : (
      <>
        <p>{google ? "Entre para criar ou editar seu perfil." : "Receba um link de acesso por e-mail para criar ou editar seu perfil."}</p>
        <label>Seu e-mail
          <input ref={input} type="email" name="email" autoComplete="email" required maxLength={254} value={email} onChange={event => {
            setEmail(event.target.value);
            setNow(Date.now());
            setError("");
          }} placeholder="voce@exemplo.com" aria-describedby={error ? "login-hint login-error" : "login-hint"} disabled={!!sending} />
        </label>
        <p className="pe-hint" id="login-hint">Já participa pelo documento? Use o e-mail que cadastrou nele.</p>
      </>
    )}
    {error && <p className="pe-error" id="login-error" role="alert">{error}</p>}
    <div className="email-actions">
      <ActionButton type="submit" disabled={!!sending || counting}>
        {sending === "email" ? "Enviando…" : counting ? `Solicitar em ${remaining} s` : sent ? "Reenviar link" : "Enviar link de acesso"}
      </ActionButton>
      {sent && <ActionButton variant="secondary" disabled={!!sending} onClick={() => {
        setEmail("");
        setSent(false);
        setResent(false);
        setError("");
        requestAnimationFrame(() => input.current?.focus());
      }}>Usar outro e-mail</ActionButton>}
    </div>
    {google && <div className="google-login">
      <span aria-hidden="true">ou</span>
      <button className="btn google-login-button" type="button" onClick={openGoogle} disabled={!!sending} aria-describedby={sent ? undefined : "login-hint"}>
        {sending === "google" ? "Abrindo o Google…" : "Continuar com Google"}
      </button>
    </div>}
  </form>;
}
