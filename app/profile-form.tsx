"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import type { Member } from "./member-types";
import PhotoPicker from "./photo-picker";
import { authenticatedFetch } from "./supabase-auth";
import "./profile-form.css";

type Props = {
  member?: Member;
  onSaved: (member: Member) => void;
  onDeleted: () => void;
  onCancel: () => void;
};

export default function ProfileForm({ member, onSaved, onDeleted, onCancel }: Props) {
  const [links, setLinks] = useState(() => (member?.links ?? []).map((link, key) => ({ ...link, key })));
  const nextKey = useRef(links.length);
  const [busy, setBusy] = useState<"saving" | "deleting" | null>(null);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const addLinkButton = useRef<HTMLButtonElement>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || confirmDelete) return;
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    const skills = [...new Set(field("skills").split(",").map(value => value.trim()).filter(Boolean))];
    if (skills.length > 12 || skills.some(skill => skill.length > 70)) {
      setError("Use até 12 competências, com no máximo 70 caracteres cada.");
      event.currentTarget.querySelector<HTMLInputElement>('[name="skills"]')?.focus();
      return;
    }
    const profile = {
      name: field("name"), role: field("role"), organization: field("organization"),
      location: field("location"), bio: field("bio"), photo: field("photo") || null, skills,
      links: links.map(({ key }) => ({ label: field(`label-${key}`), url: field(`url-${key}`) })),
    };
    setError("");
    setBusy("saving");
    try {
      const response = await authenticatedFetch("/api/members", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile),
      });
      const result = await response.json() as { member?: Member; error?: string };
      if (!response.ok || !result.member?.id) {
        setError(result.error || "Não foi possível salvar. Tente novamente.");
        return;
      }
      onSaved(result.member);
    } catch {
      setError("Não foi possível salvar. Confira sua conexão e tente novamente.");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (busy || !confirmDelete) return;
    setError("");
    setBusy("deleting");
    try {
      const response = await authenticatedFetch("/api/members", { method: "DELETE" });
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        setError(result.error || "Não foi possível excluir. Tente novamente.");
        return;
      }
      onDeleted();
    } catch {
      setError("Não foi possível excluir. Confira sua conexão e tente novamente.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <form className="profile-editor" onSubmit={save}>
      <fieldset disabled={Boolean(busy) || confirmDelete} className="pe-fields">
        <p className="pe-intro">Qualquer pessoa com o link do diretório pode ver seu perfil. Só o nome é obrigatório.</p>
        <label>Nome completo <small>(obrigatório)</small>
          <input name="name" autoComplete="name" required minLength={2} maxLength={100} defaultValue={member?.name} />
        </label>
        <label>Área de atuação
          <input name="role" maxLength={160} placeholder="Ex. Engenharia de dados" defaultValue={member?.role} />
        </label>
        <div className="pe-columns">
          <label>Organização
            <input name="organization" autoComplete="organization" maxLength={120} defaultValue={member?.organization} />
          </label>
          <label>Localização
            <input name="location" maxLength={120} placeholder="Cidade, estado" defaultValue={member?.location} />
          </label>
        </div>
        <label>Sobre você
          <textarea name="bio" maxLength={1200} rows={3} placeholder="Conte em que trabalha ou que conexões busca." defaultValue={member?.bio} />
        </label>
        <label>Competências e interesses
          <input name="skills" aria-describedby="pe-skills-hint" placeholder="Python, pesquisa, design" defaultValue={member?.skills.join(", ")} />
          <span className="pe-hint" id="pe-skills-hint">Separe os itens por vírgula. Você pode adicionar até 12.</span>
        </label>
        <fieldset className="pe-links">
          <legend>Links de contato</legend>
          <p className="pe-hint">Inclua seu LinkedIn, portfólio ou outro canal que queira compartilhar.</p>
          {links.map((link, index) => (
            <div className="pe-link-row" key={link.key}>
              <label>Título <span className="pe-sr">do link {index + 1}</span>
                <input name={`label-${link.key}`} id={`pe-link-${link.key}`} maxLength={60} required placeholder="LinkedIn" defaultValue={link.label} />
              </label>
              <label>Endereço <span className="pe-sr">do link {index + 1}</span>
                <input name={`url-${link.key}`} type="url" maxLength={2048} required placeholder="https://" defaultValue={link.url} />
              </label>
              <button className="icon-btn pe-remove-link" aria-label={`Remover link ${index + 1}`} type="button" onClick={() => {
                setLinks(links.filter(item => item.key !== link.key));
                requestAnimationFrame(() => addLinkButton.current?.focus());
              }}><Trash2 size={17} aria-hidden="true" /></button>
            </div>
          ))}
          <button type="button" ref={addLinkButton} className="pe-add-link" disabled={links.length >= 8} onClick={() => {
            const key = nextKey.current++;
            setLinks([...links, { key, label: "", url: "" }]);
            requestAnimationFrame(() => document.getElementById(`pe-link-${key}`)?.focus());
          }}>
            <Plus size={16} aria-hidden="true" />{links.length >= 8 ? "Limite de 8 links atingido" : "Adicionar link"}
          </button>
        </fieldset>
        <PhotoPicker initialPhoto={member?.photo} />
      </fieldset>
      {error && <p className="pe-error" role="alert">{error}</p>}
      {confirmDelete ? (
        <div className="pe-confirm" role="group" aria-labelledby="pe-delete-question">
          <strong id="pe-delete-question">Excluir seu perfil da rede?</strong>
          <p>As pessoas deixarão de encontrar seus dados neste diretório.</p>
          <div className="pe-actions">
            <button className="btn btn-light" type="button" autoFocus disabled={Boolean(busy)} onClick={() => {
              setConfirmDelete(false);
              setError("");
              requestAnimationFrame(() => deleteButton.current?.focus());
            }}>Manter perfil</button>
            <button type="button" className="btn pe-danger" disabled={Boolean(busy)} onClick={remove}>
              {busy === "deleting" ? "Excluindo…" : "Sim, excluir perfil"}
            </button>
          </div>
        </div>
      ) : (
        <div className="pe-actions pe-footer">
          {member && <button type="button" className="pe-delete" ref={deleteButton} disabled={Boolean(busy)} onClick={() => {
            setError("");
            setConfirmDelete(true);
          }}>Excluir perfil</button>}
          <button className="btn btn-light" type="button" onClick={onCancel} disabled={Boolean(busy)}>Cancelar</button>
          <button className="btn btn-primary" type="submit" disabled={Boolean(busy)}>
            {busy === "saving" ? "Salvando…" : member ? "Salvar alterações" : "Criar perfil"}
          </button>
        </div>
      )}
    </form>
  );
}
