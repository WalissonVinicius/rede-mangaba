"use client";

import { Film, Upload, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { categories, hostedVideoLimit, projectInput, projectVideo, stages, type Project, type ProjectInput, type Showcase } from "../lib/showcase";
import { ActionButton } from "./site-actions";
import { showcaseAction } from "./showcase-client";
import { memberHeaders } from "./supabase-auth";

const fieldMessages: Record<keyof ProjectInput, string> = {
  name: "Digite um nome de 2 a 76 caracteres.",
  url: "Digite um endereço que comece com https://.",
  category: "Escolha uma categoria da lista.",
  stage: "Escolha uma etapa da lista.",
  description: "Descreva o projeto em 8 a 600 caracteres.",
  cover: "Digite um endereço que comece com https:// ou deixe em branco.",
};

export function ProjectForm({ project, done, cancel, onBusy, hosted = false }: {
  project?: Project;
  done: (value: Showcase & { id: string }) => void;
  cancel: () => void;
  onBusy?: (busy: boolean) => void;
  hosted?: boolean;
}) {
  const id = useId();
  const [fields, setFields] = useState<Partial<Record<keyof ProjectInput, string>>>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState("");
  const [fileError, setFileError] = useState("");
  const [posterFrame, setPosterFrame] = useState<number>();
  const [videoReady, setVideoReady] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [removeVideo, setRemoveVideo] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const videoPreview = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);
  const sizeLabel = hosted ? "3 MB" : "32 MB";
  const [poster, setPoster] = useState<Blob | null>(null);

  function captureFrame(video: HTMLVideoElement | null) {
    if (!video || !video.videoWidth || video.readyState < 2) return Promise.resolve(null);
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(video.videoWidth, 640);
    canvas.height = Math.max(1, Math.round(video.videoHeight * canvas.width / video.videoWidth));
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", .78));
  }

  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview);
  }, [preview]);

  function selectFile(next?: File) {
    const invalid = next && ((!/\.mp4$/i.test(next.name) && next.type !== "video/mp4") || next.size === 0 || next.size > (hosted ? hostedVideoLimit : 32 * 1024 * 1024));
    setFileError(invalid ? `Escolha um MP4 válido de até ${sizeLabel}.` : "");
    if (invalid) return;
    setFile(next);
    setPreview(next ? URL.createObjectURL(next) : "");
    setPosterFrame(undefined);
    setPoster(null);
    setVideoReady(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const input = projectInput.safeParse(Object.fromEntries(new FormData(form)));
    if (!input.success) {
      const invalid = input.error.issues.map(issue => issue.path[0] as keyof ProjectInput);
      setFields(Object.fromEntries(invalid.map(name => [name, fieldMessages[name]])));
      setError("");
      requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    if (fileError) { fileInput.current?.parentElement?.querySelector("button")?.focus(); return; }

    busy.current = true;
    setPending(true);
    setFields({});
    setError("");
    onBusy?.(true);
    try {
      if (!file) {
        done(await showcaseAction<Showcase & { id: string }>({ action: "save", id: project?.id, project: input.data, removeVideo }));
        return;
      }
      const body = new FormData();
      body.set("file", file);
      body.set("project", JSON.stringify(input.data));
      body.set("frame", String(posterFrame ?? 0));
      if (hosted) {
        const cover = poster ?? await captureFrame(videoPreview.current);
        if (!cover) throw Error("O vídeo ainda está carregando. Aguarde para usar um quadro na capa.");
        body.set("poster", cover, "capa.jpg");
      }
      if (project) body.set("id", project.id);
      const headers = await memberHeaders();
      const result = await new Promise<Showcase & { id: string }>((resolve, reject) => {
        const upload = new XMLHttpRequest();
        upload.open("POST", "/api/showcase/video");
        headers.forEach((value, key) => upload.setRequestHeader(key, value));
        upload.responseType = "json";
        upload.timeout = 90000;
        upload.upload.onprogress = event => {
          if (event.lengthComputable) setProgress(Math.round(100 * event.loaded / event.total));
        };
        upload.onload = () => upload.status === 200 ? resolve(upload.response) :
          reject(new Error(upload.response?.error ?? "O envio falhou. Tente novamente."));
        upload.onerror = upload.ontimeout = () => reject(new Error("A conexão caiu durante o envio. Tente novamente."));
        upload.send(body);
      });
      done(result);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Tente novamente.";
      if (/^(O vídeo|Envie um vídeo|Exporte o MP4|Não consegui ler o vídeo)/.test(message)) setFileError(message);
      else setError(message);
    } finally {
      busy.current = false;
      setPending(false);
      setProgress(undefined);
      onBusy?.(false);
    }
  }

  function feedback(name: keyof ProjectInput) {
    return fields[name] && <small id={id + name} className="project-error" role="alert">{fields[name]}</small>;
  }

  function fieldState(name: keyof ProjectInput) {
    return {
      name,
      "aria-invalid": Boolean(fields[name]),
      "aria-describedby": fields[name] ? id + name : undefined,
      onChange: () => { if (fields[name]) setFields(current => ({ ...current, [name]: undefined })); },
    };
  }

  const videoHelp = id + "video-help";
  const videoError = id + "video-error";
  const existingVideo = removeVideo ? undefined : project?.video;
  return <form className="project-form" noValidate onSubmit={save}>
    <fieldset disabled={pending}>
      <label>Nome do sistema<input {...fieldState("name")} required maxLength={76} defaultValue={project?.name} />{feedback("name")}</label>
      <label>Link do sistema<input {...fieldState("url")} type="url" required maxLength={900} placeholder="https://" defaultValue={project?.url} />{feedback("url")}</label>
      <label>Categoria<select {...fieldState("category")} defaultValue={project?.category ?? categories[0]}>{categories.map(item => <option key={item}>{item}</option>)}</select>{feedback("category")}</label>
      <label>Etapa<select {...fieldState("stage")} defaultValue={project?.stage ?? stages[0]}>{stages.map(item => <option key={item}>{item}</option>)}</select>{feedback("stage")}</label>
      <label className="project-form-wide">O que ele resolve?<textarea {...fieldState("description")} rows={3} required maxLength={600} defaultValue={project?.description} />{feedback("description")}</label>
      <label className="project-form-wide">URL da capa (opcional)<input {...fieldState("cover")} type="url" maxLength={900} placeholder="https://" defaultValue={project?.cover} />{feedback("cover")}</label>

      <div className="project-form-wide project-video-field">
        <h4>Vídeo de demonstração</h4>
        <p id={videoHelp}>Opcional. MP4 com vídeo H.264 e áudio AAC, quando houver. Até {sizeLabel} e 60 segundos.</p>
        {/* Aceternity File Upload, adapted to a single file and a native chooser. */}
        <div className="project-upload" data-dragging={dragging || undefined}
          onDragOver={event => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = pending ? "none" : "copy";
            if (!pending) setDragging(true);
          }}
          onDragLeave={event => {
            if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false);
          }}
          onDrop={event => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            setDragging(false);
            if (pending) return;
            if (event.dataTransfer.files.length !== 1) { setFileError("Escolha um vídeo por vez."); return; }
            selectFile(event.dataTransfer.files[0]);
          }}>
          <input ref={fileInput} type="file" accept="video/mp4,.mp4" hidden onChange={event => {
            const selected = event.target.files?.[0];
            if (selected) selectFile(selected);
            event.target.value = "";
          }} />
          <span className="project-upload-icon" aria-hidden="true">{file ? <Film size={22} /> : <Upload size={22} />}</span>
          <div className="project-upload-copy">
            <strong>{file?.name ?? (existingVideo ? "Vídeo publicado" : "Prévia em vídeo")}</strong>
            <small>{file ? `${(file.size / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} MB` :
              <span className="project-drop-hint">Arraste um MP4 para cá</span>}</small>
          </div>
          <ActionButton variant="secondary" type="button" aria-describedby={fileError ? `${videoHelp} ${videoError}` : videoHelp}
            onClick={() => fileInput.current?.click()}>{file || existingVideo ? "Substituir vídeo" : "Escolher vídeo"}</ActionButton>
        </div>
        {fileError && <p id={videoError} className="project-error" role="alert">{fileError}</p>}
        {file && preview ? <div className="project-video-editor">
          <video key={preview} ref={videoPreview} src={preview} controls playsInline preload="metadata" aria-label="Prévia do vídeo para a publicação"
            onLoadedMetadata={event => {
              if (event.currentTarget.duration > 60) setFileError("O vídeo deve ter até 60 segundos.");
              else setVideoReady(true);
            }}
            onError={() => { setVideoReady(false); setFileError("Não foi possível reproduzir o arquivo. Confira se o MP4 usa H.264 e AAC."); }} />
          <div className="project-actions">
            <ActionButton variant="secondary" type="button" disabled={!videoReady} onClick={async () => {
              const video = videoPreview.current;
              if (hosted) setPoster(await captureFrame(video));
              setPosterFrame(video?.currentTime ?? 0);
            }}>Usar este quadro na capa</ActionButton>
            <button type="button" className="project-text-action" onClick={() => selectFile()}><X size={16} /> Remover seleção</button>
          </div>
          {posterFrame !== undefined && <small role="status">Quadro escolhido em {posterFrame.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s.</small>}
        </div> : project && existingVideo ? <div className="project-video-editor">
          <video src={projectVideo(project.id, existingVideo.version)} poster={projectVideo(project.id, existingVideo.version, true)} controls playsInline preload="none" aria-label="Vídeo publicado" />
          <button type="button" className="project-text-action" onClick={() => { setRemoveVideo(true); setFileError(""); }}><X size={16} /> Remover vídeo</button>
        </div> : removeVideo || fileError ? <button type="button" className="project-text-action" onClick={() => { setRemoveVideo(false); setFileError(""); }}>
          {removeVideo ? "Manter o vídeo publicado" : "Continuar sem vídeo"}
        </button> : null}
      </div>
    </fieldset>
    {error && <p className="project-error" role="alert">{error}</p>}
    <div className="project-actions">
      <ActionButton type="submit" disabled={pending}>{pending ? progress === undefined ? "Salvando…" :
        progress === 100 ? "Preparando a capa…" : `Enviando ${progress}%` : "Salvar projeto"}</ActionButton>
      <ActionButton variant="secondary" type="button" disabled={pending} onClick={cancel}>Cancelar</ActionButton>
    </div>
    {pending && <span className="count-accessible" role="status">{file ? "Enviando vídeo." : "Salvando projeto."}</span>}
  </form>;
}
