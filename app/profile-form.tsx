"use client";

import { AlertCircle, ArrowUpRight, Check, Plus, Trash2, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { localProfileSchema, profileSchema } from "../lib/profile";
import {
  contactAddress, contactIdentity, contactLabel, makeLinkDrafts, socialFieldKeys, socialFields, socialKind, type LinkDraft,
} from "../lib/profile-links";
import type { Member } from "./member-types";
import PhotoPicker, { resolveProfilePhoto } from "./photo-picker";
import { SocialIcon } from "./social-icon";
import { authenticatedFetch } from "./supabase-auth";
import { ActionButton } from "./site-actions";
import "./profile-editor.css";

type Props = {
  member?: Member;
  preview?: boolean;
  onSaved: (member: Member) => void;
  onDeleted: () => void;
  onCancel: () => void;
};

export default function ProfileForm({ member, preview, onSaved, onDeleted, onCancel }: Props) {
  const [name, setName] = useState(member?.name ?? "");
  const [links, setLinks] = useState(() => makeLinkDrafts(member?.links ?? []));
  const nextKey = useRef(links.length);
  const [busy, setBusy] = useState<"saving" | "deleting" | null>(null);
  const [error, setError] = useState("");
  const [fieldIssue, setFieldIssue] = useState<{ name: string; message: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const addLinkButton = useRef<HTMLButtonElement>(null);

  function changeLink(key: number, edit: Partial<Pick<LinkDraft, "label" | "url">>) {
    setLinks(current => current.map(link => link.key === key ? { ...link, ...edit } : link));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || confirmDelete) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const field = (key: string) => String(data.get(key) ?? "").trim();
    function invalid(message: string, inputName: string) {
      const input = form.elements.namedItem(inputName);
      if (input instanceof HTMLElement) {
        setFieldIssue({ name: inputName, message });
        const details = input.closest("details");
        if (details) details.open = true;
        requestAnimationFrame(() => input.focus());
      } else setError(message);
    }

    const filled = links.filter(link => link.url.trim() || (link.slot === "custom" && link.label.trim()));
    const seen = new Set<string>();
    const contacts = [];
    for (const link of filled) {
      const url = contactAddress(link.slot, link.url);
      const label = contactLabel(link, url);
      const inputName = "address-" + link.key;
      if (!url) return invalid("Preencha o endereço ou remova o link.", inputName);
      if (link.slot !== "custom" && link.slot !== "portfolio" && socialKind({ label, url }) !== link.slot) {
        return invalid("Informe um perfil do " + socialFields[link.slot].label + " neste campo.", inputName);
      }
      const identity = contactIdentity(url);
      if (seen.has(identity)) return invalid("Este endereço aparece duas vezes. Mantenha apenas um dos links.", inputName);
      seen.add(identity);
      contacts.push({ label, url });
    }
    const skillText = field("skills");
    const skills = member && skillText === member.skills.join(", ") ? member.skills :
      [...new Set(skillText.split(",").map(value => value.trim()).filter(Boolean))];
    const checked = (preview ? localProfileSchema : profileSchema).safeParse({
      name, role: field("role"), organization: field("organization"), location: field("location"),
      bio: field("bio"), photo: field("photo") || null, skills, links: contacts,
      ...(preview ? { offers: field("offers"), looking: field("looking") } : {}),
    });
    if (!checked.success) {
      const issue = checked.error.issues[0];
      const [fieldName, index] = issue.path;
      const target = fieldName === "links" ? "address-" + filled[Number(index ?? 8)]?.key : String(fieldName);
      return invalid(issue.message, target);
    }

    setError("");
    setFieldIssue(null);
    setBusy("saving");
    try {
      let photo;
      try {
        photo = await resolveProfilePhoto(data);
      } catch (cause) {
        setFieldIssue({ name: "photo", message: cause instanceof Error ? cause.message : "Não foi possível salvar a foto. Tente novamente." });
        requestAnimationFrame(() => document.getElementById("portrait-upload-action")?.focus());
        return;
      }
      const response = await authenticatedFetch("/api/members", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...checked.data, photo }),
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

  function addressInput(link: LinkDraft, placeholder: string) {
    return <>
      <input name={"address-" + link.key} id={"member-address-" + link.key} inputMode="url" maxLength={2048}
        autoCapitalize="none" spellCheck={false} autoCorrect="off" placeholder={placeholder} value={link.url}
        {...fieldAttributes("address-" + link.key)} onChange={event => changeLink(link.key, { url: event.target.value })} />
      <input type="hidden" name={"url-" + link.key} value={contactAddress(link.slot, link.url)} />
    </>;
  }

  function fieldAttributes(name: string, hint?: string) {
    const invalid = fieldIssue?.name === name;
    return { "aria-invalid": invalid || undefined, "aria-describedby": [hint, invalid && "member-field-error"].filter(Boolean).join(" ") || undefined };
  }

  function fieldError(name: string) {
    return fieldIssue?.name === name && <span className="editor-field-error" id="member-field-error" role="alert">{fieldIssue.message}</span>;
  }

  const customLinks = links.filter(link => link.slot === "custom");
  const linkLimit = links.filter(link => link.url.trim() || link.slot === "custom").length >= 8;

  return <form className="member-editor" onSubmit={save} onInput={event => {
    if (error) setError("");
    if (event.target instanceof HTMLElement && fieldIssue?.name === event.target.getAttribute("name")) setFieldIssue(null);
  }}>
    <p className="editor-intro">Quem tiver o link do diretório poderá ver seu perfil.</p>
    <fieldset className="editor-body" disabled={Boolean(busy) || confirmDelete}>
      <PhotoPicker initialPhoto={member?.photo} name={name} uploadError={fieldIssue?.name === "photo" ? fieldIssue.message : undefined}
        clearError={() => { if (fieldIssue?.name === "photo") setFieldIssue(null); }} />

      <section className="editor-section" aria-labelledby="member-about">
        <h3 id="member-about">Apresentação</h3>
        <div className="editor-grid">
          <label className="editor-field">Nome completo <span className="field-note">obrigatório</span>
            <input name="name" autoComplete="name" required minLength={2} maxLength={100} value={name}
              {...fieldAttributes("name")} onChange={event => setName(event.target.value)} placeholder="Como você se chama?" />
            {fieldError("name")}
          </label>
          <label className="editor-field">Área de atuação
            <input name="role" autoComplete="organization-title" maxLength={160} placeholder="Ex. Engenharia de dados" defaultValue={member?.role} {...fieldAttributes("role")} />
            {fieldError("role")}
          </label>
          <label className="editor-field">Organização
            <input name="organization" autoComplete="organization" maxLength={120} placeholder="Empresa ou instituição" defaultValue={member?.organization} {...fieldAttributes("organization")} />
            {fieldError("organization")}
          </label>
          <label className="editor-field">Localização
            <input name="location" maxLength={120} placeholder="Cidade, estado" defaultValue={member?.location} {...fieldAttributes("location")} />
            {fieldError("location")}
          </label>
          <label className="editor-field full-width">Sobre você
            <textarea name="bio" maxLength={1200} rows={3} placeholder="Conte em que trabalha ou que conexões busca." defaultValue={member?.bio} {...fieldAttributes("bio")} />
            {fieldError("bio")}
          </label>
          <label className="editor-field full-width">Competências e interesses
            <input name="skills" placeholder="Python, pesquisa, design" defaultValue={member?.skills.join(", ")} {...fieldAttributes("skills", "member-skills-hint")} />
            <span className="editor-help" id="member-skills-hint">Separe por vírgulas. Você pode incluir até 12.</span>
            {fieldError("skills")}
          </label>
        </div>
      </section>

      {preview && <section className="editor-section" aria-labelledby="member-collaboration">
        <h3 id="member-collaboration">Colaboração</h3>
        <div className="editor-grid">
          <label className="editor-field">Posso ajudar com
            <textarea name="offers" maxLength={260} rows={2} defaultValue={member?.offers} placeholder="Ex. Revisar APIs ou testar um produto" {...fieldAttributes("offers")} />
            {fieldError("offers")}
          </label>
          <label className="editor-field">Estou buscando
            <textarea name="looking" maxLength={260} rows={2} defaultValue={member?.looking} placeholder="Ex. Alguém para testar meu aplicativo" {...fieldAttributes("looking")} />
            {fieldError("looking")}
          </label>
        </div>
      </section>}
      <section className="editor-section editor-links" aria-labelledby="member-links">
        <h3 id="member-links">Redes e links</h3>
        <div className="editor-grid">
          {socialFieldKeys.map(kind => {
            const link = links.find(row => row.slot === kind)!;
            return <div className="editor-field" key={kind}>
              <label htmlFor={"member-address-" + link.key}>{socialFields[kind].label}</label>
              <div className="editor-address"><SocialIcon kind={kind} size={19} />
                {addressInput(link, socialFields[kind].placeholder)}
              </div>
              {fieldError("address-" + link.key)}
            </div>;
          })}
        </div>
        {customLinks.map((link, index) => <div className="editor-custom" key={link.key} role="group" aria-labelledby={"custom-title-" + link.key}>
          <div className="editor-custom-heading">
            <span id={"custom-title-" + link.key}><SocialIcon link={{ label: link.label, url: contactAddress("custom", link.url) }} />Outro link {index + 1}</span>
            <button type="button" className="editor-remove" aria-label={"Remover outro link " + (index + 1)} onClick={() => {
              setLinks(current => current.filter(row => row.key !== link.key));
              requestAnimationFrame(() => addLinkButton.current?.focus());
            }}><X size={17} aria-hidden="true" /></button>
          </div>
          <div className="editor-custom-fields">
            <div className="editor-field">
              <label htmlFor={"member-address-" + link.key}>Endereço</label>
              {addressInput(link, "site.com.br ou e-mail")}
              {fieldError("address-" + link.key)}
            </div>
            <label className="editor-field">Título <span className="field-note">opcional</span>
              <input maxLength={60} placeholder="Ex. Meu blog" value={link.label}
                onChange={event => changeLink(link.key, { label: event.target.value })} />
            </label>
          </div>
        </div>)}
        <button type="button" ref={addLinkButton} className="editor-add" disabled={linkLimit} onClick={() => {
          const key = nextKey.current++;
          setLinks(current => [...current, { key, slot: "custom", label: "", url: "" }]);
          requestAnimationFrame(() => document.getElementById("member-address-" + key)?.focus());
        }}><Plus size={16} aria-hidden="true" />{linkLimit ? "Limite de 8 links atingido" : "Adicionar outro link"}</button>
      </section>
    </fieldset>

    <div className="editor-footer">
      {error && <p className="editor-error" role="alert"><AlertCircle size={17} aria-hidden="true" />{error}</p>}
      {confirmDelete ? <div className="editor-confirm" role="group" aria-labelledby="member-delete-question">
        <strong id="member-delete-question">Excluir seu perfil da rede?</strong>
        <p>As pessoas deixarão de encontrar seus dados no diretório.</p>
        <div className="editor-actions">
          <ActionButton variant="secondary" autoFocus disabled={Boolean(busy)} onClick={() => {
            setConfirmDelete(false);
            setError("");
            requestAnimationFrame(() => deleteButton.current?.focus());
          }}>Manter perfil</ActionButton>
          <button className="btn editor-danger" type="button" disabled={Boolean(busy)} onClick={remove}>
            {busy === "deleting" ? "Excluindo…" : "Sim, excluir perfil"}
          </button>
        </div>
      </div> : <div className="editor-actions">
        {member && <button className="editor-delete" type="button" ref={deleteButton} disabled={Boolean(busy)} onClick={() => {
          setError("");
          setConfirmDelete(true);
        }}><Trash2 size={15} aria-hidden="true" />Excluir perfil</button>}
        <ActionButton variant="secondary" className="editor-cancel" onClick={onCancel} disabled={Boolean(busy)}>Cancelar</ActionButton>
        <ActionButton className="editor-save" type="submit" disabled={Boolean(busy)}>
          {busy === "saving" ? "Salvando…" : member ? "Salvar alterações" : "Criar perfil"}
          {member ? <Check aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}
        </ActionButton>
      </div>}
    </div>
  </form>;
}
