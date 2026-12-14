"use client";
/* eslint-disable @next/next/no-img-element -- arquivos enviados pelos membros, servidos pela própria API */

import { Film, ImagePlus, Smile, Sparkles, Upload, X } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { ActionButton } from "../site-actions";
import { authenticatedFetch, memberHeaders } from "../supabase-auth";
import type { FaceMedia, FaceVoteState, MediaKind } from "@/lib/face-vote";

type Pending = { key: string; kind: MediaKind; name: string; preview?: string; progress: number; error?: string; file: File };
type Draft = NonNullable<FaceVoteState["draft"]>;

const isVideo = (file: File) => file.type.startsWith("video/") || /\.(mov|mp4|m4v|webm|3gp|mkv|avi)$/i.test(file.name);
const MB = 1024 * 1024;
const videoType = (file: File) => file.type
  || ({ mov: "video/quicktime", webm: "video/webm", "3gp": "video/3gpp", mkv: "video/x-matroska" } as Record<string, string>)[
    file.name.split(".").pop()?.toLowerCase() ?? ""] || "video/mp4";

// Envio com barra de progresso (o fetch ainda não mede envio). Devolve o JSON da resposta.
function transfer(method: string, url: string, body: Blob, headers: Headers, progress: (value: number) => void) {
  return new Promise<unknown>((resolve, reject) => {
    const upload = new XMLHttpRequest();
    upload.open(method, url);
    headers.forEach((value, key) => upload.setRequestHeader(key, value));
    upload.responseType = "json";
    upload.timeout = 15 * 60_000;
    upload.upload.onprogress = event => { if (event.lengthComputable) progress(event.loaded / event.total); };
    upload.onload = () => upload.status >= 200 && upload.status < 300 ? resolve(upload.response)
      : reject(new Error(upload.response?.error ?? (upload.status === 413 ? "O arquivo é grande demais." : "O envio falhou.")));
    upload.onerror = upload.ontimeout = () => reject(new Error("A conexão caiu. Tente de novo."));
    upload.send(body);
  });
}

async function postJson<T>(url: string, body: BodyInit, type: string) {
  const headers = await memberHeaders();
  headers.set("Content-Type", type);
  const response = await fetch(url, { method: "POST", headers, body });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "O envio falhou.");
  return data as T;
}

// No site, a hospedagem só aceita corpos de até 4,5 MB: fotos maiores são reduzidas aqui mesmo, no aparelho.
async function shrink(kind: MediaKind, file: File) {
  if (file.size <= 4 * MB) return file;
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("Não consegui abrir essa imagem. Tente outra."); });
  const side = kind === "figurinha" ? 1024 : 2400;
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, kind === "figurinha" ? "image/png" : "image/jpeg", .9));
  if (!blob || blob.size > 4 * MB) throw new Error("A imagem deve ter até 4 MB.");
  return blob;
}

// Duração e um quadro do vídeo (a capa), lidos no aparelho antes de enviar.
function videoFrame(file: File) {
  return new Promise<{ seconds: number; poster: Blob }>((resolve, reject) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    const fail = () => { URL.revokeObjectURL(url); reject(new Error("Este aparelho não abriu o vídeo. Exporte em MP4 e tente de novo.")); };
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onerror = fail;
    video.onloadedmetadata = () => { video.currentTime = Math.min(1, video.duration / 2 || 0); };
    video.onseeked = () => {
      const scale = Math.min(1, 900 / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(poster => {
        URL.revokeObjectURL(url);
        if (poster) resolve({ seconds: video.duration, poster });
        else fail();
      }, "image/jpeg", .85);
    };
    video.src = url;
  });
}

// Um arquivo por requisição. Na prévia vai cru para a API, que converte tudo; no site hospedado o vídeo
// sobe direto para o Storage por um link assinado e a API só confere e registra.
async function send(kind: MediaKind, file: File, hosted: boolean, progress: (value: number) => void) {
  const api = "/api/rosto/midia?tipo=" + kind;
  if (!hosted || kind !== "video") {
    const body = hosted ? await shrink(kind, file) : file;
    const headers = await memberHeaders();
    headers.set("Content-Type", body.type || "application/octet-stream");
    return await transfer("POST", api, body, headers, progress) as FaceMedia;
  }
  if (file.size > 50 * MB) throw new Error("No site, o vídeo deve ter até 50 MB.");
  const { seconds, poster } = await videoFrame(file);
  if (seconds > 180) throw new Error("O vídeo deve ter até 3 minutos.");
  const type = videoType(file);
  const ticket = await postJson<{ id: string; url: string }>(api + "&etapa=assinar", JSON.stringify({ size: file.size, type }), "application/json");
  await transfer("PUT", ticket.url, file, new Headers({ "Content-Type": type }), progress);
  return await postJson<FaceMedia>(api + "&arquivo=" + ticket.id, poster, "image/jpeg");
}

function DropZone({ icon, title, hint, accept, multiple = true, onFiles, children }: {
  icon: ReactNode; title: string; hint: string; accept: string; multiple?: boolean; onFiles: (files: File[]) => void; children?: ReactNode;
}) {
  const [over, setOver] = useState(false);
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    onFiles([...event.dataTransfer.files].slice(0, multiple ? undefined : 1));
  };
  return <div className="entry-zone" data-over={over || undefined}
    onDragOver={event => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setOver(true); } }}
    onDragLeave={() => setOver(false)} onDrop={drop}>
    {/* O rótulo inteiro abre o seletor: no celular aparecem galeria, câmera e arquivos. */}
    <label className="entry-pick">
      <input className="entry-file" type="file" accept={accept} multiple={multiple}
        onChange={event => { onFiles([...event.currentTarget.files ?? []]); event.currentTarget.value = ""; }} />
      <span className="entry-pick-icon" aria-hidden="true">{icon}</span>
      <span className="entry-pick-copy"><strong>{title}</strong><small>{hint}</small></span>
      <span className="entry-pick-cta" aria-hidden="true"><Upload size={16} /> Escolher</span>
    </label>
    {children}
  </div>;
}

export function EntryForm({ draft, member, signedIn, hosted, onSaved }: {
  draft: Draft | null; member: boolean; signedIn: boolean; hosted: boolean; onSaved: () => void;
}) {
  const [media, setMedia] = useState<FaceMedia[]>(draft?.media ?? []);
  const [pending, setPending] = useState<Pending[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const previews = useRef<string[]>([]);
  const entry = draft?.entry;

  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach(url => URL.revokeObjectURL(url));
  }, []);

  if (!member) {
    return <div className="face-gate entry-gate">
      <p>{signedIn ? "Salve seu perfil na Rede para enviar um personagem." : "Só membros cadastrados enviam personagens. Entre e salve seu perfil."}</p>
      <a className="site-action site-action-primary" href="/pessoas?voltar=enviar#meu-perfil">{signedIn ? "Salvar meu perfil" : "Entrar para enviar"}</a>
    </div>;
  }

  const patch = (key: string, change: Partial<Pending>) => setPending(list => list.map(item => item.key === key ? { ...item, ...change } : item));

  function start(item: Pending) {
    patch(item.key, { progress: 0, error: undefined });
    send(item.kind, item.file, hosted, value => patch(item.key, { progress: value })).then(saved => {
      setPending(list => list.filter(other => other.key !== item.key));
      setMedia(list => [...list.filter(other => saved.kind !== "capa" || other.kind !== "capa"), saved]);
    }, cause => patch(item.key, { error: cause instanceof Error ? cause.message : "O envio falhou." }));
  }

  function add(files: File[], pick: (file: File) => MediaKind) {
    const items: Pending[] = files.map(file => {
      const kind = pick(file);
      const preview = kind === "video" ? undefined : URL.createObjectURL(file);
      if (preview) previews.current.push(preview);
      return { key: crypto.randomUUID(), kind, name: file.name, file, progress: 0, preview };
    });
    setPending(list => [...list.filter(item => items.every(next => next.kind !== "capa" || item.kind !== "capa")), ...items]);
    items.forEach(start);
  }

  async function remove(file: FaceMedia) {
    const response = await fetch("/api/rosto/midia/" + file.id, { method: "DELETE", headers: await memberHeaders() });
    if (response.ok) setMedia(list => list.filter(item => item.id !== file.id));
    else setError((await response.json().catch(() => null))?.error ?? "Não foi possível remover o arquivo.");
  }

  async function save(form: HTMLFormElement) {
    setSaving(true);
    setError("");
    try {
      const fields = Object.fromEntries(new FormData(form));
      const response = await authenticatedFetch("/api/rosto/personagem", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? "Não foi possível salvar.");
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  const tiles = (kinds: MediaKind[]) => <>
    {media.filter(item => kinds.includes(item.kind)).map(item => <figure key={item.id} className="entry-tile" data-kind={item.kind}>
      <img src={item.poster ?? item.src} alt="" />
      {item.kind === "video" && <Film className="entry-tile-badge" size={18} aria-hidden="true" />}
      <button type="button" onClick={() => remove(item)} aria-label="Remover arquivo"><X size={16} /></button>
    </figure>)}
    {pending.filter(item => kinds.includes(item.kind)).map(item => <figure key={item.key} className="entry-tile" data-pending data-kind={item.kind}>
      {item.preview ? <img src={item.preview} alt="" /> : <span className="entry-tile-name"><Film size={20} aria-hidden="true" />{item.name}</span>}
      <figcaption>{item.error
        ? <><span role="alert">{item.error}</span> <button type="button" className="entry-retry" onClick={() => start(item)}>Tentar de novo</button></>
        : item.progress < 1 ? <progress value={item.progress} max={1} aria-label={"Enviando " + item.name} />
        : <span>{item.kind === "video" ? "Preparando o vídeo…" : "Processando…"}</span>}</figcaption>
      {item.error && <button type="button" onClick={() => setPending(list => list.filter(other => other.key !== item.key))} aria-label="Descartar">
        <X size={16} /></button>}
    </figure>)}
  </>;

  const cover = media.find(item => item.kind === "capa");
  const busy = pending.some(item => !item.error);

  return <form className="entry-form" onSubmit={event => { event.preventDefault(); save(event.currentTarget); }}>
    <section className="entry-step">
      <h3><span>1</span> Imagem principal</h3>
      <DropZone icon={<Sparkles size={22} />} accept="image/*" multiple={false} onFiles={files => add(files, () => "capa")}
        title={cover ? "Trocar imagem principal" : "Escolher imagem principal"}
        hint="Aparece na grade e no topo da página dele. Fundo transparente fica ótimo.">
        <div className="entry-tiles entry-tiles-cover">{tiles(["capa"])}</div>
      </DropZone>
    </section>

    <section className="entry-step">
      <h3><span>2</span> Quem é ele</h3>
      <div className="entry-fields">
        <label>Nome<input name="name" required minLength={2} maxLength={40} defaultValue={entry?.name} placeholder="Ex.: Gabo" /></label>
        <label className="entry-color">Cor<input name="accent" type="color" defaultValue={entry?.accent ?? "#e8a628"} /></label>
        <label className="entry-wide">Frase curta<input name="tagline" required minLength={3} maxLength={90} defaultValue={entry?.tagline}
          placeholder="Ex.: A mangaba brasileira em pessoa." /></label>
        <label className="entry-wide">História e informações <small>opcional</small>
          <textarea name="about" rows={4} maxLength={1500} defaultValue={entry?.about}
            placeholder="De onde ele veio, personalidade, o que inspirou o desenho…" /></label>
      </div>
    </section>

    <section className="entry-step">
      <h3><span>3</span> Material <small>opcional</small></h3>
      <DropZone icon={<ImagePlus size={22} />} accept="image/*,video/*" onFiles={files => add(files, file => isVideo(file) ? "video" : "imagem")}
        title="Fotos e vídeos" hint={hosted ? "Artes, rascunhos, animações. Vídeo de até 3 minutos e 50 MB."
          : "Artes, rascunhos, animações. Vídeo de até 3 minutos, de qualquer celular."}>
        <div className="entry-tiles">{tiles(["imagem", "video"])}</div>
      </DropZone>
      <DropZone icon={<Smile size={22} />} accept="image/*" onFiles={files => add(files, () => "figurinha")}
        title="Figurinhas" hint="Viram 512×512 com fundo transparente, o tamanho das figurinhas do WhatsApp.">
        <div className="entry-tiles entry-tiles-stickers">{tiles(["figurinha"])}</div>
      </DropZone>
    </section>

    <footer className="entry-foot">
      {error && <p className="face-error" role="alert">{error}</p>}
      <ActionButton type="submit" disabled={saving || busy || !cover}>
        {busy ? "Aguarde os envios…" : saving ? "Salvando…" : entry ? "Salvar alterações" : "Publicar personagem"}
      </ActionButton>
      {!cover && !busy && <small>Escolha a imagem principal para publicar.</small>}
    </footer>
  </form>;
}
