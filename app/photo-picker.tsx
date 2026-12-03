"use client";

import { ArrowUpFromLine, Camera, Check, ChevronDown, Link2, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { initials } from "./identity-art";
import { authenticatedFetch } from "./supabase-auth";
import "./photo-picker.css";

type Candidate = { url: string; source: string };
const formats = ["image/jpeg", "image/png", "image/webp"];
const maxUpload = 4 * 1024 * 1024;
const maxSelection = 25 * 1024 * 1024;

function isPhotoUrl(address: string) {
  try {
    const url = new URL(address);
    return url.protocol === "https:" && !url.username && !url.password && address.length <= 2048;
  } catch { return false; }
}

function checkFile(file: File) {
  if (!formats.includes(file.type)) throw Error("Escolha uma foto em JPG, PNG ou WebP.");
  if (!file.size || file.size > maxSelection) throw Error("Escolha uma foto de até 25 MB.");
}

async function prepareUpload(file: File): Promise<Blob> {
  checkFile(file);
  if (file.size <= maxUpload) return file;
  const bitmap = await createImageBitmap(file).catch(() => { throw Error("O navegador não conseguiu abrir a foto. Escolha outro arquivo."); });
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Não foi possível preparar a foto. Escolha uma imagem menor.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      blob => blob && blob.size <= maxUpload ? resolve(blob) : reject(Error("Não foi possível reduzir a foto. Escolha uma imagem menor.")),
      "image/jpeg", 0.88));
  } finally { bitmap.close(); }
}

export async function resolveProfilePhoto(data: FormData) {
  const file = data.get("portrait-file");
  if (!(file instanceof File) || !file.name) return String(data.get("photo") || "").trim() || null;
  const body = await prepareUpload(file);
  const response = await authenticatedFetch("/api/foto/upload", {
    method: "POST", headers: { "Content-Type": body.type }, body, signal: AbortSignal.timeout(45000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.photo !== "string" || !isPhotoUrl(result.photo)) {
    throw Error(result?.error || "Não foi possível enviar a foto. Tente salvar novamente.");
  }
  return result.photo;
}

async function suggestions(links: string[], signal: AbortSignal): Promise<Candidate[]> {
  const response = await authenticatedFetch("/api/foto", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ links }), signal,
  });
  if (response.status === 401) throw Error("Entre novamente para procurar sua foto.");
  if (!response.ok) throw Error("A busca não foi concluída. Tente de novo ou envie uma foto.");
  const { candidates } = await response.json();
  return Array.isArray(candidates) ? candidates.filter((item: Candidate) => typeof item?.source === "string" && typeof item.url === "string" && isPhotoUrl(item.url)) : [];
}

function sourceName(source: string) {
  try { return new URL(source).hostname.replace(/^www\./, ""); } catch { return source; }
}

export default function PhotoPicker({ initialPhoto = "", name = "" }: { initialPhoto?: string; name?: string }) {
  const [address, setAddress] = useState(initialPhoto);
  const [remotePreview, setRemotePreview] = useState(initialPhoto);
  const [localPreview, setLocalPreview] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [searchedLinks, setSearchedLinks] = useState<number | null>(null);
  const [searching, setSearching] = useState(false);
  const [notice, setNotice] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const selectedFile = useRef<File | null>(null);
  const searchController = useRef<AbortController | null>(null);
  const preview = localPreview || remotePreview;
  const visible = candidates.filter(c => !failed.includes(c.url));

  useEffect(() => () => { if (localPreview) URL.revokeObjectURL(localPreview); }, [localPreview]);
  useEffect(() => {
    const controller = new AbortController();
    suggestions([], AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]))
      .then(items => { if (!controller.signal.aborted && !searchController.current) setCandidates(items); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => () => searchController.current?.abort(), []);

  function selectRemote(url: string) {
    if (picker.current) picker.current.value = "";
    selectedFile.current = null;
    setLocalPreview("");
    setAddress(url);
    setRemotePreview(isPhotoUrl(url) ? url : "");
    setNotice("");
  }

  function chooseFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    function restoreFile() {
      if (selectedFile.current) {
        const selection = new DataTransfer();
        selection.items.add(selectedFile.current);
        input.files = selection.files;
      } else input.value = "";
    }
    if (!file) { restoreFile(); return; }
    try {
      checkFile(file);
      selectedFile.current = file;
      setLocalPreview(URL.createObjectURL(file));
      setNotice("");
    } catch (cause) {
      restoreFile();
      setNotice(cause instanceof Error ? cause.message : "Não foi possível abrir o arquivo.");
    }
  }

  async function find(event: MouseEvent<HTMLButtonElement>) {
    const form = event.currentTarget.form;
    if (!form || searching) return;
    const links = [...new FormData(form)].filter(([key, value]) => key.startsWith("url-") && typeof value === "string")
      .map(([, value]) => String(value).trim()).filter(Boolean);
    const controller = new AbortController();
    searchController.current?.abort();
    searchController.current = controller;
    setSearching(true);
    setNotice("");
    try {
      const items = await suggestions(links, AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]));
      if (controller.signal.aborted) return;
      if (initialPhoto && isPhotoUrl(initialPhoto) && !items.some(item => item.url === initialPhoto)) {
        items.push({ source: "Foto do seu perfil", url: initialPhoto });
      }
      setCandidates(items);
      setFailed([]);
      setSearchedLinks(links.length);
    } catch (cause) {
      if (!controller.signal.aborted) setNotice(cause instanceof Error && cause.name === "Error" ? cause.message : "A busca demorou mais que o esperado. Tente de novo ou envie uma foto.");
    } finally { if (!controller.signal.aborted) setSearching(false); }
  }

  return <fieldset className="portrait-picker">
    <legend>Foto do perfil</legend>
    <div className="portrait-row">
      <div className="portrait-preview">
        {preview && !failed.includes(preview)
          ? <img src={preview} referrerPolicy="no-referrer" alt="Prévia da sua foto" onError={() => {
            setFailed(old => [...old, preview]);
            if (localPreview) {
              selectRemote(address);
              setNotice("O arquivo não abriu como imagem. Escolha outra foto.");
            }
          }} />
          : name.trim() ? <span aria-label="Iniciais do perfil">{initials(name)}</span> : <Camera size={27} aria-label="Sem foto" />}
      </div>
      <div className="portrait-actions">
        <div className="portrait-buttons">
          <button className="portrait-upload" type="button" onClick={() => picker.current?.click()}>
            <ArrowUpFromLine size={16} aria-hidden="true" />Enviar foto
          </button>
          <button type="button" className="portrait-find" onClick={find} disabled={searching}>
            <Search size={16} aria-hidden="true" />{searching ? "Buscando…" : "Buscar nos links"}
          </button>
        </div>
        <small>{localPreview ? "Foto selecionada para salvar." : "JPG, PNG ou WebP · até 25 MB"}</small>
      </div>
      {preview && <button className="portrait-remove" type="button" aria-label="Remover foto" title="Remover foto" onClick={() => selectRemote("")}><X size={17}/></button>}
      <input ref={picker} type="file" name="portrait-file" aria-label="Escolher arquivo de foto" accept="image/jpeg,image/png,image/webp" hidden onChange={e => chooseFile(e.currentTarget)}/>
    </div>
    {visible.length > 0 && <div className="portrait-results" role="group" aria-label="Sugestões de foto">
      {visible.map(({ url, source }) => <button key={url} type="button" aria-pressed={!localPreview && address === url}
        onClick={() => selectRemote(url)} className="portrait-choice">
        <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(old => [...old, url])}/>
        <span>{source === "Conta Google" ? "Usar foto do Google" : sourceName(source)}</span>
        {!localPreview && address === url && <Check size={15} aria-label="Selecionada"/>}
      </button>)}
    </div>}
    <p className="portrait-status" role="status">{notice || (searchedLinks !== null && !visible.length && !searching
      ? searchedLinks ? "Nenhuma foto pública apareceu. Alguns sites, como o LinkedIn, podem ocultar o retrato. Você também pode enviar um arquivo." : <>Para buscar uma foto pública, <button type="button" className="portrait-add-links" onClick={e => e.currentTarget.form?.querySelector<HTMLInputElement>('.editor-links input:not([type="hidden"])')?.focus()}>adicione um perfil ou portfólio em Redes e links</button>.</>
      : !localPreview && remotePreview && failed.includes(remotePreview) ? "Essa imagem não abriu. Confira o endereço ou envie uma foto." : "")}</p>
    <details className="portrait-manual"><summary><Link2 size={14} aria-hidden="true"/> Usar endereço de uma imagem <ChevronDown size={13} aria-hidden="true"/></summary>
      <label>URL direta da foto
        <input type="url" name="photo" value={localPreview ? "" : address} pattern="https://.+" maxLength={2048} placeholder="https://" onChange={e => {
          if (picker.current) picker.current.value = "";
          selectedFile.current = null;
          setLocalPreview("");
          setAddress(e.target.value);
          setNotice("");
        }} onBlur={e => { if (!localPreview) selectRemote(e.target.value.trim()); }} />
      </label>
    </details>
  </fieldset>;
}
