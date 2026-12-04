"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowUpRight, Check, ExternalLink, Film, Heart, Leaf, Link2, Plus, Search, Sprout, X } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { NumberTicker, useReducedMotion } from "./community-motion";
import { HeartSpark } from "./heart-spark";
import { ProjectForm } from "./project-form";
import { ActionButton, ActionLink } from "./site-actions";
import { HeroBackground } from "./visual-effects";
import { categories, projectCoverSources, projectVideo, rankProjects, stages, systems, type Project, type Showcase, type SiteHeart } from "../lib/showcase";
import { showcaseAction } from "./showcase-client";
import "./projects.css";
import { authenticatedFetch, onSessionChange } from "./supabase-auth";

const ElectricLogo = dynamic(() => import("./bits/ElectricLogo"), { ssr: false });

function CommunityHeart({ value, onChange }: { value: SiteHeart; onChange: (value: SiteHeart) => void }) {
  const [busy, setBusy] = useState(false);
  const [burst, setBurst] = useState(0);
  const [error, setError] = useState(false);
  async function react() {
    setBusy(true);
    setError(false);
    try {
      const next = await showcaseAction<SiteHeart>({ action: "site-heart", liked: !value.liked });
      onChange(next);
      if (next.liked) setBurst(n => n + 1);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return <div className="community-heart">
    <button className="btn" type="button" aria-label="Curtir a Rede Mangaba" aria-pressed={value.liked} disabled={busy} onClick={react}>
      <Heart size={18} fill={value.liked ? "currentColor" : "none"} aria-hidden="true" />
      Curtir a rede <span aria-hidden="true">{value.count}</span><HeartSpark burst={burst} />
    </button>
    <span className="community-heart-status" role="status">{error ? "A curtida falhou. Tente novamente." : value.liked ? "Você curtiu a Rede Mangaba." : ""}</span>
  </div>;
}

export function useProjects() {
  const [data, setData] = useState<Showcase>({ projects: systems, preview: false, signedIn: false });
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  const reload = useCallback(() => {
    setLoading(true);
    setLoadError("");
    setVersion(version => version + 1);
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    authenticatedFetch("/api/showcase", { signal: abort.signal, cache: "no-store" })
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      }).then(setData).catch(() => {
        if (!abort.signal.aborted) setLoadError("Não foi possível carregar a vitrine.");
      }).finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [version]);
  useEffect(() => onSessionChange(reload), [reload]);

  async function heart(project: Project) {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    try {
      const result = await showcaseAction<Showcase>({ action: "heart", id: project.id, liked: !project.liked });
      const confirmed = result.projects.find(item => item.id === project.id);
      if (!confirmed) throw Error("O projeto não está disponível.");
      setData(current => ({ ...current, signedIn: result.signedIn, profileId: result.profileId,
        projects: current.projects.map(item => item.id === project.id ? { ...item, hearts: confirmed.hearts, liked: confirmed.liked } : item),
      }));
      return !project.liked && confirmed.liked;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function acceptSavedProject(result: Showcase & { id: string }) {
    const saved = result.projects.find(item => item.id === result.id);
    if (!saved) throw Error("Não foi possível carregar o projeto salvo.");
    setData(current => {
      const previous = current.projects.find(item => item.id === saved.id);
      const project = previous ? { ...saved, hearts: previous.hearts, liked: previous.liked } : saved;
      return { ...current, signedIn: result.signedIn, profileId: result.profileId,
        projects: [...current.projects.filter(item => item.id !== saved.id), project],
      };
    });
  }

  return { ...data, loading, loadError, pending, heart, acceptSavedProject, setData, reload };
}

function projectHash(id: string) {
  return "#projeto/" + encodeURIComponent(id);
}

function ProjectCover({ project, playable = false, decorative = false }: { project: Project; playable?: boolean; decorative?: boolean }) {
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [videoError, setVideoError] = useState("");
  const [readyImage, setReadyImage] = useState("");
  const [waitingVideo, setWaitingVideo] = useState("");
  const video = project.video;
  const videoUrl = video && projectVideo(project.id, video.version);
  const poster = video && projectVideo(project.id, video.version, true);
  const brokenVideo = Boolean(videoUrl && videoError === videoUrl);
  const image = projectCoverSources(project, !playable).find(source => !failedImages.includes(source));
  const alt = decorative ? "" : (image === poster ? "Capa do vídeo de " : "Capa de ") + project.name;

  return <div className="project-media">
    <div className="project-cover">
      {videoUrl && playable && !brokenVideo
        ? <video key={videoUrl} controls playsInline preload="none" poster={poster} src={videoUrl}
            aria-label={"Vídeo de " + project.name} onError={() => setVideoError(videoUrl)}
            onWaiting={() => setWaitingVideo(videoUrl)} onPlaying={() => setWaitingVideo("")} onCanPlay={() => setWaitingVideo("")} />
        : image
          ? <>
            {readyImage !== image && <span className="project-media-skeleton project-skeleton" aria-hidden="true" />}
            <Image key={image} width={880} height={495} unoptimized src={image} alt={alt}
              loading="lazy" referrerPolicy="no-referrer" onLoad={() => setReadyImage(image)}
              className={readyImage !== image ? "project-image-pending" : undefined}
              onError={() => setFailedImages(previous => [...previous, image])} />
          </>
          : <span className="project-cover-mark" aria-hidden={decorative || undefined}><Sprout size={28} aria-hidden="true" />{project.name}</span>}
      {playable && videoUrl && !brokenVideo && waitingVideo === videoUrl && <span className="project-video-skeleton project-skeleton" aria-hidden="true" />}
      {video && !playable && <span className="project-video-badge"><Film size={16} aria-hidden="true" /> Vídeo · {video.duration} s</span>}
    </div>
    {brokenVideo && <p className="project-video-error" role="status">O vídeo está indisponível.</p>}
  </div>;
}

type ProjectState = ReturnType<typeof useProjects>;

function HeartControl({ project, state }: { project: Project; state: ProjectState }) {
  const countId = useId();
  const [burst, setBurst] = useState(0);
  const [error, setError] = useState("");
  const ref = useRef<HTMLButtonElement>(null);
  const disabled = state.pending || state.loading || !(state.preview || state.writable);

  async function select() {
    if (disabled) return;
    const hadFocus = document.activeElement === ref.current;
    setError("");
    try {
      if (await state.heart(project)) setBurst(value => value + 1);
      if (hadFocus) requestAnimationFrame(() => {
        if (document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar o coração. Tente novamente.");
    }
  }

  return <div className="project-reaction">
    <button ref={ref} className="project-heart" type="button" aria-disabled={disabled}
      aria-pressed={project.liked} aria-label={"Curtir " + project.name}
      aria-describedby={countId}
      onClick={select}>
      <span><Heart size={19} fill={project.liked ? "currentColor" : "none"} aria-hidden="true" /><HeartSpark burst={burst} /></span>
      <span aria-hidden="true"><NumberTicker value={project.hearts} /></span>
    </button>
    <span id={countId} className="count-accessible">{project.hearts + (project.hearts === 1 ? " curtida" : " curtidas")}</span>
    {error && <p className="project-heart-error" role="alert">{error}</p>}
  </div>;
}

function ProjectCard({ project, state, reduced, highlight }: { project: Project; state: ProjectState; reduced: boolean; highlight?: string }) {
  const href = projectHash(project.id);
  return <motion.article className="project-card" layout={reduced ? false : "position"}
    transition={{ type: "spring", stiffness: 330, damping: 31 }}>
    <a href={href} className="project-card-image glare-hover" aria-label={"Ver projeto " + project.name}>
      <motion.div layoutId={reduced ? undefined : "card-cover-" + project.id}><ProjectCover project={project} decorative /></motion.div>
    </a>
    <div className="project-card-body">
      <div className="project-card-meta">
        <div className="project-card-category">
          {highlight && <span className="project-highlight">{highlight}</span>}
          <span>{project.category} · {project.stage}</span>
        </div>
        <HeartControl project={project} state={state} />
      </div>
      <motion.h3 layoutId={reduced ? undefined : "card-title-" + project.id}><a href={href}>{project.name}<ArrowUpRight size={19} aria-hidden="true" /></a></motion.h3>
      <p>{project.description}</p>
      <div className="project-card-authorship">
        {project.authorId
          ? <a className="project-text-action" href={"/pessoas#perfil/" + project.authorId}>{project.author}</a>
          : <span>{project.author}</span>}
        <a className="project-text-action" href={project.url} target="_blank" rel="noopener noreferrer" aria-label={"Abrir site de " + project.name}>Abrir site <ExternalLink size={15} aria-hidden="true" /></a>
        {project.office && <Link href={"/agentes?projeto=" + project.id} className="project-text-action">Visitar escritório <ArrowUpRight size={16} aria-hidden="true" /></Link>}
      </div>
    </div>
  </motion.article>;
}

type Sheet = { id: string; fromCatalog: boolean };

function readSheet(): Sheet | null {
  const id = location.hash.match(/^#projeto\/([a-z0-9-]{1,80})$/i)?.[1];
  if (!id) return null;
  return { id, fromCatalog: Boolean(history.state?.mangabaProjectSheet) };
}

export default function ProjectsGallery({ authorId, openEditor }: { authorId?: string; openEditor: boolean }) {
  const state = useProjects();
  const reduced = useReducedMotion();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [stage, setStage] = useState("");
  const [order, setOrder] = useState("hearts");
  const [own, setOwn] = useState(false);
  const [editor, setEditor] = useState(openEditor);
  const [editorBusy, setEditorBusy] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [toast, setToast] = useState("");
  const searchField = useRef<HTMLInputElement>(null);
  const openEditorButton = useRef<HTMLButtonElement>(null);
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLAnchorElement>(null);
  const openerScroll = useRef<{ left: number; top: number }>(null);

  useEffect(() => {
    const update = () => setSheet(readSheet());
    update();
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
    };
  }, []);

  const editorVisible = editor && (state.preview || state.writable);
  useEffect(() => { if (editorVisible) editorHeading.current?.focus(); }, [editorVisible]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3600);
    return () => clearTimeout(timer);
  }, [toast]);

  const projects = own ? state.projects.filter(project => project.mine) : state.projects;
  const authorName = authorId ? projects.find(project => project.authorId === authorId)?.author : undefined;
  const needle = search.trim().toLocaleLowerCase("pt-BR");
  const items = rankProjects(projects.filter(project =>
    (!authorId || project.authorId === authorId) &&
    (!category || project.category === category) && (!stage || project.stage === stage) &&
    (!needle || [project.name, project.description, project.author].join(" ").toLocaleLowerCase("pt-BR").includes(needle))), order === "recent");
  const filtered = Boolean(needle || category || stage || own);
  const rankLabel = order === "recent" ? "Mais recente" : items[0]?.hearts ? "Mais curtido" : undefined;
  const highlight = !filtered && items.length > 1 ? rankLabel : undefined;

  function closeEditor() {
    setEditor(false);
    const url = new URL(location.href);
    if (url.searchParams.has("cadastrar")) {
      url.searchParams.delete("cadastrar");
      history.replaceState(history.state, "", url);
    }
    requestAnimationFrame(() => openEditorButton.current?.focus({ preventScroll: true }));
  }

  function launchSheet(id: string) {
    openerScroll.current = { left: window.scrollX, top: window.scrollY };
    history.pushState({ ...history.state, mangabaProjectSheet: true }, "", projectHash(id));
    setSheet({ id, fromCatalog: true });
  }

  function openProject(event: MouseEvent<HTMLElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href^='#projeto/']") : null;
    if (!link || !event.currentTarget.contains(link)) return;
    event.preventDefault();
    opener.current = link;
    launchSheet(link.hash.slice(9));
  }

  function closeSheet() {
    if (history.state?.mangabaProjectSheet) history.back();
    else {
      history.replaceState(history.state, "", location.pathname + location.search);
      setSheet(null);
    }
  }

  function restoreFocus() {
    const target = opener.current?.isConnected ? opener.current : searchField.current;
    target?.focus({ preventScroll: true });
    if (openerScroll.current) window.scrollTo({ ...openerScroll.current, behavior: "instant" });
    opener.current = null;
    openerScroll.current = null;
  }

  function clearFilters() {
    setSearch("");
    setCategory("");
    setStage("");
    setOrder("hearts");
    setOwn(false);
    searchField.current?.focus();
  }

  return <section id="projetos" className="project-gallery" aria-labelledby="systems-title" aria-busy={state.loading || undefined} onClick={openProject}>
    <LayoutGroup id="showcase">
      <div className="project-hero">
        <HeroBackground kind="projects" />
        <div className="project-hero-art" aria-hidden="true">
          <div className="project-electric-mark">
            <Image src="/brand/mangaba-icon.png" alt="" width={293} height={292} loading="eager" unoptimized />
            {!reduced && <ElectricLogo src="/brand/mangaba-icon.png" theme="light" scale={.74} color="#7e380f" glowColor="#ffe187"
              intensity={.85} fill={0} speed={.65} arcs={2} flicker={.12} />}
          </div>
        </div>
        <div className="shell project-hero-inner">
          <div className="project-hero-intro">
            <h1 id="systems-title">{authorId ? "Projetos do membro" : "Projetos da rede"}<span>.</span></h1>
            {(authorName || !authorId) && <p>{authorName ?? "Conheça os sistemas criados pela comunidade Mangaba."}</p>}
            <div className="project-hero-actions">
              <ActionLink href="#vitrine">Explorar projetos</ActionLink>
              {state.siteHeart && <CommunityHeart value={state.siteHeart}
                onChange={siteHeart => state.setData(current => ({ ...current, siteHeart }))} />}
            </div>
          </div>
        </div>
      </div>

      <section id="vitrine" className="shell project-catalog" aria-labelledby="project-catalog-title" tabIndex={-1}>
        <div className="project-section-heading">
          <h2 id="project-catalog-title">Vitrine de projetos</h2>
          {(state.preview || state.writable) && <ActionButton ref={openEditorButton} variant="secondary" type="button" disabled={editorBusy} aria-expanded={editor}
            aria-controls={editorVisible ? "project-editor" : undefined} onClick={() => editor ? closeEditor() : setEditor(true)}>
            <Plus size={18} aria-hidden="true" /> Cadastrar projeto
          </ActionButton>}
        </div>
        {editorVisible && <section id="project-editor" className="project-editor" aria-labelledby="new-system-title">
          <h3 ref={editorHeading} tabIndex={-1} id="new-system-title">Cadastrar projeto</h3>
          {state.profileId ? <ProjectForm hosted={!state.preview} cancel={closeEditor} onBusy={setEditorBusy} done={result => {
            state.acceptSavedProject(result);
            closeEditor();
            setToast("Projeto publicado.");
            launchSheet(result.id);
          }} /> : <div className="project-author-gate">
            <p>Entre e salve seu perfil para publicar projetos em seu nome.</p>
            <div className="project-actions">
              <ActionLink href="/pessoas?voltar=projetos#meu-perfil">Abrir meu perfil</ActionLink>
              <ActionButton variant="secondary" type="button" onClick={closeEditor}>Cancelar</ActionButton>
            </div>
          </div>}
        </section>}
        <div className="project-gallery-filters" role="group" aria-label="Filtros dos projetos">
          <label className="project-search"><Search size={20} aria-hidden="true" />
            <input ref={searchField} type="search" aria-label="Buscar por projeto ou autoria" placeholder="Buscar por projeto ou autoria"
              value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <label><span>Categoria</span><select value={category} onChange={event => setCategory(event.target.value)}><option value="">Todas</option>{categories.map(item => <option key={item}>{item}</option>)}</select></label>
          <label><span>Etapa</span><select value={stage} onChange={event => setStage(event.target.value)}><option value="">Todas</option>{stages.map(item => <option key={item}>{item}</option>)}</select></label>
          <label><span>Ordenar por</span><select value={order} onChange={event => setOrder(event.target.value)}><option value="hearts">Mais curtidos</option><option value="recent">Mais recentes</option></select></label>
        </div>
        <div className="project-result">
          <span role="status">{state.loading ? "Carregando projetos…" : items.length + (items.length === 1 ? " projeto" : " projetos")}</span>
          {state.signedIn && !authorId && <ActionButton variant="secondary" type="button" aria-pressed={own} onClick={() => setOwn(!own)}>Meus projetos</ActionButton>}
          {authorId && <Link href="/projetos" className="project-text-action">Ver todos os projetos <ArrowUpRight size={16} aria-hidden="true" /></Link>}
          {filtered && <button type="button" className="project-text-action" onClick={clearFilters}>Limpar filtros</button>}
          {state.loadError && <p role="alert">{state.loadError} <button className="project-text-action" type="button" onClick={state.reload}>Tentar novamente</button></p>}
        </div>
        {state.loading ? <div className="project-gallery-grid" aria-hidden="true">
          {[0, 1].map(id => <div className="project-card project-card-placeholder" key={id}>
            <div className="project-skeleton" />
            <div className="project-card-body"><span className="project-skeleton" /><span className="project-skeleton" /><span className="project-skeleton" /></div>
          </div>)}
        </div> : items.length ? <div className="project-gallery-grid">
          {items.map((project, index) => <ProjectCard key={project.id} project={project} state={state} reduced={reduced} highlight={index === 0 ? highlight : undefined} />)}
        </div> : <div className="project-empty"><Leaf size={24} aria-hidden="true" /><h3>Nenhum projeto encontrado</h3></div>}
      </section>
      <ProjectDialog sheet={sheet} state={state} reduced={reduced} close={closeSheet} restoreFocus={restoreFocus} toast={toast} notify={setToast} />
    </LayoutGroup>
    {toast && !sheet && <p role="status" className="project-toast"><Check size={17} aria-hidden="true" />{toast}</p>}
  </section>;
}

function ProjectDialog({ sheet, state, reduced, close, restoreFocus, toast, notify }: {
  sheet: Sheet | null; state: ProjectState; reduced: boolean; close: () => void; restoreFocus: () => void;
  toast: string; notify: (message: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const backdropDown = useRef(false);
  const [busy, setBusy] = useState(false);
  const project = state.projects.find(item => item.id === sheet?.id);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!sheet || !element || element.open) return;
    element.showModal();
    closeButton.current?.focus({ preventScroll: true });
    element.scrollTop = 0;
  }, [sheet]);

  function finishExit() {
    if (sheet || !dialog.current?.open) return;
    dialog.current.close();
    restoreFocus();
  }

  return <dialog className="project-sheet" ref={dialog} aria-labelledby="project-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}
    onPointerDown={event => { backdropDown.current = event.target === event.currentTarget; }}
    onClick={event => { if (!busy && backdropDown.current && event.target === event.currentTarget) close(); }}>
    <AnimatePresence onExitComplete={finishExit}>
      {sheet && <motion.div key={sheet.id} className="project-sheet-panel"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        transition={{ duration: reduced ? 0 : .19 }}>
        <button className="project-sheet-close" ref={closeButton} type="button" aria-label="Fechar projeto" disabled={busy} onClick={close}><X size={22} /></button>
        {project ? <ProjectInfo project={project} state={state} animateFromCard={!reduced && sheet.fromCatalog} close={close} setBusy={setBusy} notify={notify} />
          : <header className="project-sheet-header"><h2 id="project-dialog-title">{state.loading ? "Carregando projeto…" : "Projeto não encontrado"}</h2></header>}
        {toast && <p role="status" className="project-toast"><Check size={17} aria-hidden="true" />{toast}</p>}
      </motion.div>}
    </AnimatePresence>
  </dialog>;
}

function ProjectInfo({ project, state, animateFromCard, close, setBusy, notify }: {
  project: Project; state: ProjectState; animateFromCard: boolean; close: () => void; setBusy: (busy: boolean) => void; notify: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const [saving, setSaving] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const formHeading = useRef<HTMLHeadingElement>(null);
  const share = location.origin + "/projetos/" + encodeURIComponent(project.id);

  useEffect(() => { if (editing) formHeading.current?.focus(); }, [editing]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 3000);
    return () => clearTimeout(timer);
  }, [copied]);

  function closeEditor() {
    setEditing(false);
    requestAnimationFrame(() => editButton.current?.focus({ preventScroll: true }));
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText(share); setCopied(true); setError(""); notify("Link copiado."); }
    catch { setError("Copie o endereço no campo abaixo."); }
  }

  async function remove() {
    if (removing || !window.confirm("Remover " + project.name + " da vitrine?")) return;
    setRemoving(true);
    setBusy(true);
    setError("");
    try {
      await showcaseAction({ action: "remove", id: project.id });
      state.setData(data => ({ ...data, projects: data.projects.filter(item => item.id !== project.id) }));
      notify("Projeto removido.");
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível remover o projeto.");
    } finally {
      setRemoving(false);
      setBusy(false);
    }
  }

  return <>
    <header className="project-sheet-header">
      <p className="project-eyebrow">{project.category} · {project.stage}</p>
      <motion.h2 id="project-dialog-title" layoutId={animateFromCard ? "card-title-" + project.id : undefined}>{project.name}</motion.h2>
      <p className="project-sheet-author">Por {project.author}</p>
    </header>
    <motion.div layoutId={animateFromCard ? "card-cover-" + project.id : undefined} className="project-sheet-media">
      <ProjectCover project={project} playable />
    </motion.div>
    <div className="project-sheet-content">
      <div className="project-sheet-description"><p>{project.description}</p><HeartControl project={project} state={state} /></div>
      <div className="project-actions">
        <ActionLink href={project.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" /> Abrir sistema</ActionLink>
        {project.authorId && <ActionLink variant="secondary" href={"/pessoas#perfil/" + project.authorId}>Ver criador</ActionLink>}
        {project.office && <ActionLink variant="secondary" href={"/agentes?projeto=" + project.id}>Visitar escritório</ActionLink>}
      </div>
      <div className="project-sheet-tools">
        <button className="project-text-action" type="button" onClick={copyLink}>{copied ? <Check size={17} aria-hidden="true" /> : <Link2 size={17} aria-hidden="true" />}Copiar link</button>
        {project.mine && <button className="project-text-action" ref={editButton} type="button" disabled={saving || removing} aria-expanded={editing} aria-controls={editing ? "edit-project" : undefined}
          onClick={() => editing ? closeEditor() : setEditing(true)}>Editar projeto</button>}
        {project.mine && !project.office && <Link href={"/agentes?projeto=" + project.id} className="project-text-action">Vincular agentes do GitHub <ArrowUpRight size={16} aria-hidden="true" /></Link>}
      </div>
      {error && <p className="project-error" role="alert">{error}</p>}
      {error.startsWith("Copie") && <label className="project-copy-fallback">Link do projeto<input readOnly value={share} onFocus={event => event.target.select()} /></label>}
      {editing && <section id="edit-project" className="project-editor project-editor-in-sheet" aria-labelledby="edit-project-title">
        <h3 ref={formHeading} tabIndex={-1} id="edit-project-title">Editar projeto</h3>
        <ProjectForm hosted={!state.preview} project={project} cancel={closeEditor} onBusy={busy => { setSaving(busy); setBusy(busy); }} done={value => {
          state.acceptSavedProject(value);
          closeEditor();
          setCopied(false);
          setError("");
          notify("Projeto salvo.");
        }} />
        <button type="button" className="project-text-action project-remove" disabled={saving || removing} onClick={remove}>Remover projeto</button>
      </section>}
    </div>
  </>;
}

export function MemberProjectLinks({ memberId, projects }: { memberId: string; projects: Project[] }) {
  const items = projects.filter(project => project.authorId === memberId).slice(0, 3);
  return items.length > 0 && <div className="member-projects">
    <h3>Projetos na vitrine</h3>
    {items.map(project => <a href={"/projetos" + projectHash(project.id)} key={project.id}>{project.name}<ArrowUpRight size={15} aria-hidden="true" /></a>)}
  </div>;
}
