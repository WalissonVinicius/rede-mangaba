"use client";

import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { preload, useFormStatus } from "react-dom";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, GitCommitHorizontal, GitFork, LoaderCircle, MonitorPlay, Pause, Play, X } from "lucide-react";
import { useMotionValue } from "motion/react";
import type { DeskAgent, Harness, Office } from "@/lib/github-office";
import { projectVideo, type Project } from "@/lib/showcase";
import dynamic from "next/dynamic";
import { HeroBackground } from "../visual-effects";
import { ActionButton, ActionLink } from "../site-actions";
import { useReducedMotion } from "../community-motion";
import { officeAvatarAppearance } from "@/lib/office-seating";
import { exampleRoomHref, type PublicOffice } from "@/lib/public-offices";
import { advanceOfficeClock, stepDuration } from "./office-playback";
import { OfficeStepPlayer } from "./office-step-player";
import { authenticatedFetch } from "../supabase-auth";
import { useProjects } from "../projects-ui";

const Office3D = dynamic(() => import("./office-3d"), { ssr: false });
const noSteps: NonNullable<Office["steps"]> = [];

function roomLink(repo: string, harness?: Harness, agent?: string, project?: string) {
  const params = new URLSearchParams();
  if (repo) params.set("repositorio", repo);
  if (project) params.set("projeto", project);
  if (harness) params.set("harness", harness);
  if (agent) params.set("agente", agent);
  return "/agentes?" + params;
}

function ImportButton() {
  const { pending } = useFormStatus();
  return <ActionButton className="office-submit" type="submit" disabled={pending}>
    {pending ? <><LoaderCircle className="office-spinner" size={17} aria-hidden="true" /> Lendo o GitHub…</> : "Importar agentes"}
  </ActionButton>;
}

export function OfficeEntrance({ repo, error, visit, visitLabel, project, children }: {
  repo: string; error: string; visit?: string; visitLabel: string; project?: string; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  function openImport() {
    if (!dialog.current || dialog.current.open) return;
    dialog.current.returnValue = "";
    dialog.current.showModal();
    input.current?.focus();
  }

  useEffect(() => {
    if (error) {
      openImport();
      input.current?.focus();
    }
    else if (repo && dialog.current?.open) dialog.current.close("imported");
  }, [repo, error]);

  return <header className="office-entrance">
    <HeroBackground kind="agents" />
    <div className="shell office-entrance-content">
      <div className="office-entrance-copy">
        <h1>Conheça os agentes da comunidade</h1>
        <div className="office-actions">
          {visit && <ActionLink href={visit}>{visitLabel}</ActionLink>}
          <ActionButton ref={opener} variant={visit ? "secondary" : "primary"} aria-haspopup="dialog" onClick={openImport}>Importar meu repositório</ActionButton>
        </div>
      </div>
      {children}
    </div>
    <dialog ref={dialog} className="office-import" aria-labelledby="office-import-title" onClose={event => {
      if (event.currentTarget.returnValue === "imported") document.getElementById("escritorio")?.focus();
      else opener.current?.focus();
    }}>
      <div className="office-import-heading">
        <h2 id="office-import-title">Importar meu repositório</h2>
        <button type="button" aria-label="Fechar importação" className="office-import-close" onClick={() => dialog.current?.close()}><X size={22} /></button>
      </div>
      <Form action="/agentes" className="office-import-panel" scroll={false}>
        {project && <input type="hidden" name="projeto" value={project} />}
        <label htmlFor="office-repository">Repositório público do GitHub</label>
        <div className="office-form-row">
          <span className="office-input"><GitFork size={19} aria-hidden="true" />
            <input key={repo} ref={input} type="url" id="office-repository" name="repositorio" defaultValue={repo}
              aria-invalid={error ? true : undefined} aria-describedby={error ? "office-import-error" : undefined}
              required maxLength={2048} placeholder="https://github.com/…" />
          </span>
          <ImportButton />
        </div>
        {error && <p id="office-import-error" role="alert" className="office-error">{error}</p>}
      </Form>
    </dialog>
  </header>;
}

export function OfficePublish({ draft, tracking, project, previous, harness }: {
  draft: Office; tracking: string; project?: string;
  previous?: { revision: string; office: Office }; harness?: Harness;
}) {
  const router = useRouter();
  const catalog = useProjects();
  const projects = catalog.projects.filter(item => item.mine && (!project || item.id === project));
  const [picked, setChoice] = useState("");
  const choice = projects.find(item => item.id === picked)?.id ?? projects[0]?.id ?? "";
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const oldAgents = previous?.office.agents ?? [];
  const added = draft.agents.filter(item => !oldAgents.some(old => old.id === item.id));
  const removed = oldAgents.filter(item => !draft.agents.some(next => next.id === item.id));
  const changed = draft.agents.filter(item => oldAgents.some(old => old.id === item.id && (old.name !== item.name || old.role !== item.role)));
  return <section className="office-publish" aria-label="Publicação do escritório">
    {previous && <div className="office-changes">
      <strong>Comparação com a sala publicada</strong>
      <span>Entraram: {added.map(item => item.name).join(", ") || "ninguém"}</span>
      <span>Saíram: {removed.map(item => item.name).join(", ") || "ninguém"}</span>
      <span>Mudaram: {changed.map(item => item.name).join(", ") || "ninguém"}</span>
    </div>}
    {projects.length ? <form onSubmit={async event => {
      event.preventDefault();
      if (pending || !choice) return;
      setPending(true);
      setError("");
      try {
        const response = await authenticatedFetch("/api/showcase/office", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ project: choice, tracking, commit: draft.commit, harness, expected: previous?.revision ?? "" }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        router.push(data.href);
        router.refresh();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Tente novamente.");
      } finally { setPending(false); }
    }}>
      {!project && <label>Vincular ao projeto <select value={choice} onChange={event => setChoice(event.target.value)}>
        {projects.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
      </select></label>}
      <button className="btn btn-primary" disabled={pending}>{pending ? "Confirmando no GitHub…" : previous ? "Publicar atualização" : "Publicar escritório"}</button>
    </form> : catalog.loading ? <p role="status">Carregando seus projetos…</p>
      : <p>Para publicar, vincule a equipe a um projeto seu. <Link href="/projetos?cadastrar=1">Cadastrar projeto</Link></p>}
    {error && <p className="office-error" role="alert">{error}</p>}
  </section>;
}

export function OfficeRoom({ office, agent, harness, project, seats, published, example, compact, publicExample }: {
  office?: Office; agent?: string; harness?: Harness; project?: Project;
  seats?: Record<string, number>; published?: boolean; example?: boolean; compact?: boolean;
  publicExample?: Pick<PublicOffice, "id" | "author" | "github" | "description">;
}) {
  const [selected, setSelected] = useState(agent);
  const [inspected, setInspected] = useState<string>();
  const [copyStatus, setCopyStatus] = useState("");
  const [step, setStep] = useState(0);
  const [playPreference, setPlayPreference] = useState<boolean>();
  const [profileOpen, setProfileOpen] = useState(Boolean(agent));
  const [scene, setScene] = useState<"loading" | "ready" | "unavailable">("loading");
  const [showVideo, setShowVideo] = useState(false);
  const [projectPlayer, setProjectPlayer] = useState<HTMLVideoElement | null>(null);
  const time = useMotionValue(0);
  const detailTitle = useRef<HTMLHeadingElement>(null);
  const room = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const steps = office?.steps ?? noSteps;
  const task = steps[step];
  const playing = Boolean(steps.length) && (playPreference ?? !reduced);
  const video = project?.video;
  const active = office?.agents.find(item => item.id === (inspected ?? selected ?? task?.agentId)) ?? office?.agents[0];
  const pinned = selected ?? task?.agentId ?? active?.id;
  const stations = useMemo(() => (office?.agents ?? []).map((item, index) => ({ ...item, slot: seats?.[item.id] ?? index })), [office?.agents, seats]);
  if (stations.length) preload("/vitrine/escritorio/fluffy-atlas.webp", { as: "image" });
  const source = office?.source;
  const title = published && project ? "Equipe de " + project.name : office?.title ?? (source ? "Equipe do GitHub" : "A sala está pronta");
  const repo = office && source ? "https://github.com/" + source.owner + "/" + source.repo : "";
  const folder = source?.folder.split("/").map(encodeURIComponent).join("/");
  const version = office && repo ? repo + "/tree/" + office.commit + (folder ? "/" + folder : "") : "";
  const versionLink = office && <a className="office-version" href={version} target="_blank" rel="noreferrer">
    <GitCommitHorizontal size={17} /> {example ? "Exemplo da CrewAI" : `${source?.owner}/${source?.repo}`} <code>{office.commit.slice(0, 7)}</code>
  </a>;

  useEffect(() => {
    if (!playing) return;
    let last: number | undefined;
    let frame = 0;
    let visible = true;
    function tick(now: number) {
      const previous = time.get();
      const elapsed = advanceOfficeClock(previous, now - (last ?? now), steps.length);
      const next = Math.floor(elapsed / stepDuration);
      time.set(elapsed);
      if (next !== Math.floor(previous / stepDuration)) setStep(next);
      last = now;
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      last = undefined;
      if (visible && !document.hidden) frame = requestAnimationFrame(tick);
    }
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    if (room.current) observer.observe(room.current);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [playing, steps.length, time]);

  function select(item: DeskAgent, open = false) {
    setSelected(item.id);
    setInspected(undefined);
    setCopyStatus("");
    history.replaceState(null, "", agentHref(item.id));
    if (open) {
      setProfileOpen(true);
      requestAnimationFrame(() => detailTitle.current?.focus());
    }
  }
  const agentHref = (id: string) => publicExample ? exampleRoomHref(publicExample.id, id) : example ? exampleRoomHref("1", id) :
    roomLink(published ? "" : version, published ? undefined : harness, id, project?.id) + "#escritorio";
  function seek(index: number) {
    time.set(index * stepDuration);
    setStep(index);
  }

  return <section className="office-room" id="escritorio" aria-labelledby="office-room-title" tabIndex={-1} ref={room} data-compact={compact || undefined}>
    <div className="office-room-bar">
      <div><h2 id="office-room-title">{title}</h2>
        {publicExample ? <a className="office-version" href={publicExample.github} target="_blank" rel="noreferrer">
          {publicExample.author} · GitHub <ArrowUpRight size={13} aria-hidden="true" />
        </a> : !compact && versionLink}
      </div>
      {!!stations.length && <div className="office-room-status">
        <span className="office-count">{stations.length} {stations.length === 1 ? "agente" : "agentes"}</span>
        {!!steps.length && <button type="button" className="office-play-toggle"
          onClick={() => setPlayPreference(!playing)} aria-label={playing ? "Pausar sequência" : "Reproduzir sequência"}>
          {playing ? <Pause size={17} /> : <Play size={17} />}
        </button>}
      </div>}
    </div>
    {publicExample && <p className="office-purpose">{publicExample.description}</p>}
    {!!stations.length && <>
      <div className="office-stage" data-scene={scene} aria-busy={scene === "loading" || undefined}>
        <Office3D stations={stations} activeId={active?.id} taskId={task?.agentId} time={time} onStatus={setScene}
          video={Boolean(video)} videoElement={projectPlayer} openVideo={() => setShowVideo(true)} onSelect={item => select(item, true)} />
        {scene !== "ready" && <p className="office-stage-status" role="status">
          {scene === "loading" ? <><span className="office-skeleton" aria-hidden="true" />Carregando a sala…</> : "Selecione um avatar para consultar o agente."}
        </p>}
      </div>
      <ul className="office-roster" aria-label="Agentes da equipe">
        {stations.map((item, index) => {
          const { row, column } = officeAvatarAppearance(item.id);
          return <li key={item.id}><button type="button" className="office-roster-agent" aria-label={item.name}
            aria-pressed={item.id === pinned} aria-controls="office-profile" data-working={item.id === task?.agentId || undefined}
            aria-describedby={`office-agent-role-${index}`}
            onFocus={() => setInspected(item.id)} onBlur={() => setInspected(undefined)} onClick={() => select(item)}>
            <span className="office-roster-icon" aria-hidden="true" style={{ backgroundPosition: `${column * 20}% ${row * 100 / 6}%` }} />
            <span className="office-roster-role" id={`office-agent-role-${index}`}>{item.role}</span>
          </button></li>;
        })}
      </ul>
    </>}
    <div className="office-room-layout" data-has-demo={Boolean(steps.length)}>
      {!!steps.length && <OfficeStepPlayer steps={steps} step={step} playing={playing} time={time} compact={compact}
        illustrative={Boolean(publicExample)} actor={office?.agents.find(item => item.id === task?.agentId)?.name} seek={seek} />}
      <aside className="office-detail" id="office-profile">
        {active ? <>
          {!compact && <h3 ref={detailTitle} tabIndex={-1}>{active.name}</h3>}
          <details open={profileOpen} onToggle={event => setProfileOpen(event.currentTarget.open)}>
            <summary>
              {compact ? <h3 ref={detailTitle} tabIndex={-1}>{active.name}</h3> : <span>{active.role}</span>}
              <span className="office-profile-link">Ficha do agente</span>
            </summary>
            {compact && <p>{active.role}</p>}
            {(compact || publicExample) && versionLink}
            <a className="office-text-link" href={active.source} target="_blank" rel="noreferrer">Ver definição no GitHub <ArrowUpRight size={15} /></a>
            {active.registration && <a className="office-text-link" href={active.registration} target="_blank" rel="noreferrer">Ver registro no código <ArrowUpRight size={15} /></a>}
            <button className="btn btn-light share-office-agent" type="button" onClick={async () => {
              try {
                await navigator.clipboard.writeText(new URL(agentHref(active.id), location.origin).href);
                setCopyStatus("Link copiado");
              } catch {
                history.replaceState(null, "", agentHref(active.id));
                setCopyStatus("Copie o link na barra de endereço.");
              }
            }}>Copiar link do agente</button>
            {copyStatus && <p className="office-note" role="status">{copyStatus}</p>}
            {office?.incomplete && <p className="office-note">Algumas definições ficaram fora da prévia. O importador exibe até 20 agentes por sala.</p>}
          </details>
        </> : office?.teams.length ? <>
          <h3>Escolha uma equipe</h3>
          <p>O GitHub tem mais de uma configuração de agentes nesse endereço.</p>
          <ul className="office-teams">
            {office.teams.map(team => <li key={team.harness + team.url}>
              <Link className="office-text-link" href={roomLink(team.url, team.harness, undefined, project?.id)} prefetch={false}>{team.folder || source?.repo} · {team.harness === "crewai" ? "CrewAI" : "Claude Code"} <ArrowUpRight size={15} /></Link>
            </li>)}
          </ul>
        </> : office ? <>
          <h3>Nenhum agente reconhecido</h3>
          <p>Confira se o link aponta para a pasta com as definições da equipe. Esta prévia lê equipes CrewAI e subagentes declarados no Claude Code.</p>
        </> : <>
          <h3>Uma mesa por agente</h3>
          <p>As mesas são preenchidas pelas definições encontradas no GitHub. Abra um agente para ver sua função e o arquivo de origem.</p>
        </>}
        {video && project && <div className="office-video">
          {showVideo ? <video ref={setProjectPlayer} controls playsInline preload="metadata" autoPlay poster={projectVideo(project.id, video.version, true)}
            src={projectVideo(project.id, video.version)} aria-label="Vídeo do projeto" /> :
            <button className="btn btn-light" type="button" onClick={() => setShowVideo(true)}><MonitorPlay size={17} /> Assistir ao vídeo</button>}
        </div>}
      </aside>
    </div>
  </section>;
}
