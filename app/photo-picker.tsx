"use client";

import { Image as ImageIcon, Search, UserRound } from "lucide-react";
import { useState, type MouseEvent } from "react";
import { authenticatedFetch } from "./supabase-auth";

type Candidate = { url: string; source: string };

function isPhotoUrl(value: string) {
  if (!value.startsWith("https://") || value.length > 2048 || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export default function PhotoPicker({ initialPhoto = "" }: { initialPhoto?: string }) {
  const [address, setAddress] = useState(initialPhoto);
  const [preview, setPreview] = useState(initialPhoto);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [status, setStatus] = useState("");

  function select(url: string) {
    setAddress(url);
    setPreview(isPhotoUrl(url) ? url : "");
  }

  async function find(event: MouseEvent<HTMLButtonElement>) {
    const form = event.currentTarget.form;
    if (!form || searching) return;
    const links = [...new FormData(form)].filter(([name]) => name.startsWith("url-"))
      .map(([, url]) => String(url).trim()).filter(url => /^https?:\/\//i.test(url));
    setCandidates([]);
    if (!links.length) {
      setStatus("Adicione um link de perfil ou portfólio acima, ou cole a URL de uma foto abaixo.");
      return;
    }
    setSearching(true);
    setStatus("Buscando imagens nos links informados…");
    try {
      const response = await authenticatedFetch("/api/foto", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ links }), signal: AbortSignal.timeout(30000),
      });
      if (response.status === 401) {
        setStatus("Entre novamente para buscar fotos nos seus links.");
        return;
      }
      if (!response.ok) throw new Error();
      const result = await response.json() as { candidates: Candidate[] };
      const found = result.candidates.filter(item => typeof item?.source === "string" && typeof item.url === "string" && isPhotoUrl(item.url));
      setCandidates(found);
      setStatus(found.length ? "Selecione a imagem que mostra você." : "Nenhuma foto pública encontrada. Perfis privados podem ocultar a foto. Você pode colar a URL HTTPS da imagem abaixo.");
    } catch {
      setStatus("A busca não foi concluída. Tente novamente ou cole a URL HTTPS de uma imagem.");
    } finally {
      setSearching(false);
    }
  }

  return <fieldset className="pe-photo">
    <legend>Foto de perfil</legend>
    <div className="pe-photo-tools">
      <span className="pe-photo-preview">
        {preview && isPhotoUrl(preview) && !failed.includes(preview)
          ? <img src={preview} alt="Prévia da foto de perfil" referrerPolicy="no-referrer" onError={() => setFailed(old => [...old, preview])} />
          : <UserRound size={25} aria-hidden="true" />}
      </span>
      <button type="button" className="btn btn-light" onClick={find} disabled={searching}>
        <Search size={16} aria-hidden="true" />{searching ? "Buscando…" : "Buscar foto nos meus links"}
      </button>
      {address && <button type="button" className="pe-remove-photo" onClick={() => select("")}>Remover foto</button>}
    </div>
    <p className="pe-hint pe-photo-status" role="status">{status}</p>
    {candidates.length > 0 && <div className="pe-photo-results" role="group" aria-label="Fotos encontradas">
      {candidates.map(({ url, source }, index) => <button key={url} type="button" className="pe-photo-option"
        aria-label={`Selecionar imagem ${index + 1} de ${source}`}
        disabled={failed.includes(url)} aria-pressed={address === url} onClick={() => select(url)}>
        {failed.includes(url) ? <ImageIcon size={23} aria-hidden="true" /> :
          <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(old => [...old, url])} />}
        <span>{source.startsWith("https://") || source.startsWith("http://") ? source.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] : source}
          {failed.includes(url) && <small>Imagem indisponível</small>}
        </span>
      </button>)}
    </div>}
    <label>URL direta da foto
      <input type="url" name="photo" maxLength={2048} pattern="https://.+" placeholder="https://"
        title="Use o endereço HTTPS de uma imagem." value={address}
        onChange={event => { setAddress(event.target.value); if (!event.target.value) setPreview(""); }}
        onBlur={event => select(event.target.value.trim())} />
    </label>
    {preview && failed.includes(preview) && <p className="pe-hint" role="status">Não foi possível abrir a foto. Confira se o endereço leva a uma imagem pública.</p>}
  </fieldset>;
}
