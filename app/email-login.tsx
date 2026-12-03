"use client";

import { Mail } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { loginReturnError, sendMagicLink } from "./supabase-auth";
import "./profile-form.css";

export default function EmailLogin() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [resent, setResent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(loginReturnError);
  const input = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    setError("");
    setSending(true);
    try {
      await sendMagicLink(email.trim());
      setResent(sent);
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar o link. Tente novamente.");
    } finally {
      setSending(false);
    }
  }

  return <form className="profile-editor email-login" onSubmit={submit}>
    <span className="login-icon" aria-hidden="true"><Mail size={23}/></span>
    {sent ? (
      <div className="email-sent" role="status">
        <strong>{resent ? "Enviamos um novo link" : "Confira seu e-mail"}</strong>
        <p>Abra o link enviado para <b>{email.trim()}</b> para acessar seu perfil. Se precisar, confira a pasta de spam.</p>
      </div>
    ) : (
      <>
        <p>Receba um link de acesso por e-mail para criar ou editar seu perfil.</p>
        <label>Seu e-mail
          <input ref={input} type="email" name="email" autoComplete="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} placeholder="voce@exemplo.com" aria-describedby="login-hint" disabled={sending} />
        </label>
        <p className="pe-hint" id="login-hint">Já participa pelo documento? Use o e-mail que cadastrou nele.</p>
      </>
    )}
    {error && <p className="pe-error" role="alert">{error}</p>}
    <div className="email-actions">
      <button className="btn btn-primary" type="submit" disabled={sending}>
        {sending ? "Enviando…" : sent ? "Reenviar link" : "Enviar link de acesso"}
      </button>
      {sent && <button className="btn btn-light" type="button" disabled={sending} onClick={() => {
        setSent(false);
        setResent(false);
        setError("");
        requestAnimationFrame(() => input.current?.focus());
      }}>Usar outro e-mail</button>}
    </div>
  </form>;
}
