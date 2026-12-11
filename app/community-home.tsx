"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, CircleUserRound, UsersRound } from "lucide-react";
import { motion, useMotionTemplate, useMotionValue } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BlurFade } from "./blur-fade";
import { BrowserFrame, PortraitDeck, PreviewImage, TiltedMedia, type Portrait } from "./community-visuals";
import JourneyFruit, { FruitCutout } from "./mangaba-canopy";
import { featuredProjects, systems, type Project } from "../lib/showcase";
import { facePhase } from "../lib/face-vote";
import { ActionLink } from "./site-actions";
import { HeroBackground } from "./visual-effects";
import { Avatar, AvatarSkeleton } from "./identity-art";
import { useReducedMotion } from "./community-motion";
import "./landing.css";

function oldDestination() {
  const { search, hash } = location;
  const params = new URLSearchParams(search);
  if (params.has("autor") || /^#projeto(s$|\/)/.test(hash)) return "/projetos" + search + hash;
  if (params.get("acesso") === "perfil" || params.has("code") || params.has("error") ||
    /^#(perfil\/|lista\/|meu-perfil$|pessoas$|salvos$|diretorio$|afinidades$)/.test(hash) ||
    /(?:^#|&)(?:access_token|error|error_description)=/.test(hash)) return "/pessoas" + search + hash;
}

// The gradient mode of Magic UI Magic Card follows the pointer around the native link.
function PathCard({ href, section, children }: { href: string; section: string; children: ReactNode }) {
  const x = useMotionValue(-250);
  const y = useMotionValue(-250);
  const reduced = useReducedMotion();
  const spotlight = useMotionTemplate`radial-gradient(240px circle at ${x}px ${y}px, var(--path-light), transparent)`;
  return <BlurFade className="path-wrap" inView>
    <Link className={"path-panel path-" + section} href={href} onPointerMove={event => {
      if (reduced || event.pointerType !== "mouse") return;
      const bounds = event.currentTarget.getBoundingClientRect();
      x.set(event.clientX - bounds.left);
      y.set(event.clientY - bounds.top);
    }}>
      {children}
      <motion.span aria-hidden="true" className="path-spotlight" style={{ backgroundImage: spotlight }} />
    </Link>
  </BlurFade>;
}

export default function CommunityHome() {
  const landing = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const phase = facePhase();
  const [candidates, setCandidates] = useState<Portrait[] | null>(null);
  const portraits = candidates?.slice(0, 3) ?? null;
  function skipBrokenPhoto(id: string) {
    setCandidates(current => current?.filter(member => member.id !== id) ?? null);
  }
  const [projects, setProjects] = useState<Project[] | null>(null);
  const office = projects?.filter(project => project.office)
    .sort((a, b) => (b.office?.publishedAt ?? 0) - (a.office?.publishedAt ?? 0) || a.id.localeCompare(b.id))[0];
  const officeHref = office ? "/agentes?projeto=" + encodeURIComponent(office.id) + "#escritorio" : "/agentes";

  useEffect(() => {
    function forward() {
      const target = oldDestination();
      if (target) location.replace(target);
      return Boolean(target);
    }
    if (forward()) return;
    window.addEventListener("hashchange", forward);
    const abort = new AbortController();
    fetch("/api/members?amostra=retratos&reservas=1", { signal: abort.signal }).then(async response => {
      const members = response.ok ? (await response.json()).members : [];
      if (!abort.signal.aborted) setCandidates(Array.isArray(members) ? members : []);
    }).catch(() => { if (!abort.signal.aborted) setCandidates([]); });
    fetch("/api/showcase", { signal: abort.signal }).then(async response => {
      const catalog = response.ok ? (await response.json()).projects : systems;
      if (!abort.signal.aborted) setProjects(Array.isArray(catalog) ? catalog : systems);
    }).catch(() => { if (!abort.signal.aborted) setProjects(systems); });
    return () => { abort.abort(); window.removeEventListener("hashchange", forward); };
  }, []);

  return <main className="community-main" id="main-content" aria-busy={candidates === null || projects === null || undefined}>
    <section id="inicio" className="community-opening" aria-labelledby="home-title">
      <div className="landing-field"><HeroBackground kind="home" /></div>
      <div className="shell opening-grid">
        <div className="opening-copy">
          {phase === "aberta" && <Link className="vote-pill" href="/rosto"><span className="live-dot" aria-hidden="true" />
            <span className="vote-pill-text">Concurso até domingo · Crie ou vote no rosto da Mangaba</span><ArrowRight size={16} aria-hidden="true" /></Link>}
          {phase === "encerrada" && <Link className="vote-pill" href="/rosto">
            <span className="vote-pill-text">Conheça o novo rosto da Mangaba</span><ArrowRight size={16} aria-hidden="true" /></Link>}
          <h1 id="home-title">
            <span className="headline-line">Conheça as <Link className="word-link word-people" href="/pessoas">
              <span className="word-portraits" aria-hidden="true">{portraits === null
                ? [0, 1, 2].map(slot => <AvatarSkeleton key={slot} />) : portraits.length
                ? portraits.map(member => <Avatar key={member.id} member={member} loading="eager" onPhotoError={skipBrokenPhoto}/>)
                : <UsersRound />}</span>pessoas</Link>,</span>{" "}
            <span className="headline-line">os <Link href="/projetos" className="word-link word-systems">
              <span className="word-logos" aria-hidden="true"><Image src="/brand/mangaba-icon.png" alt="" width={34} height={32} loading="eager" unoptimized/>
                <Image src="/brand/cnpjfy.svg" alt="" width={32} height={32} loading="eager" unoptimized /></span>projetos</Link>
              {" e os "}<Link href={officeHref} className="word-link word-agents">
                <Image src="/vitrine/fluffy-exemplo.webp" alt="" width={43} height={43} loading="eager" unoptimized />agentes</Link></span>{" "}
            <span className="headline-line">que dão vida à <span className="brand-pill"><span className="brand-lockup">
                <Image className="hero-wordmark" src="/brand/mangaba-logo.webp" alt="Mangaba" width={328} height={62} unoptimized />
                <JourneyFruit landing={landing} />
            </span></span>.</span>
          </h1>
          <nav className="opening-actions" aria-label="Ações da comunidade">
            <a className="home-action shimmer-link" href="#comunidade">
              <span className="shimmer-track" aria-hidden="true"><span className="shimmer-spark" /></span>
              <span>Explorar a comunidade</span><span className="explore-arrow"><ArrowDown size={17} aria-hidden="true" /></span>
            </a>
            <Link className="home-action hover-link" href="/pessoas#meu-perfil">
              <span className="hover-link-dot" aria-hidden="true" />
              <span className="hover-link-label"><CircleUserRound size={17} aria-hidden="true" /> Meu perfil</span>
              <span className="hover-link-active" aria-hidden="true">Meu perfil <ArrowRight size={17} /></span>
            </Link>
          </nav>
        </div>
      </div>
    </section>

    <section id="comunidade" className="shell home-paths three-paths" aria-label="Explore a comunidade">
      <PathCard href="/pessoas" section="people">
          <TiltedMedia><PortraitDeck members={portraits} onPhotoError={skipBrokenPhoto} /></TiltedMedia>
          <div className="path-caption"><div><h2>Pessoas</h2><p>Encontre alguém para construir junto.</p></div><ArrowUpRight /></div>
      </PathCard>
      <PathCard href="/projetos" section="projects">
          <TiltedMedia><div className="product-pair">
            {projects === null ? [0, 1].map(slot => <div key={slot} className="browser-frame pending-frame skeleton-fill" aria-hidden="true" />)
              : featuredProjects(projects).map(system => <BrowserFrame key={system.id} project={system} />)}
          </div></TiltedMedia>
          <div className="path-caption"><div><h2>Projetos</h2><p>Experimente os sistemas da comunidade.</p></div><ArrowUpRight /></div>
      </PathCard>
      <PathCard href={officeHref} section="agents">
          <TiltedMedia>{projects === null ? <span className="office-snapshot skeleton-fill" aria-hidden="true" /> :
            <PreviewImage src={office ? "/api/showcase/office?" + new URLSearchParams({ projeto: office.id, revisao: office.office?.revision ?? "" }) : "/api/showcase/office?exemplo=carrosseis"}
              label={office ? "Sala de " + office.name : "Escritório da Fábrica de Carrosséis"} className="office-snapshot" width={640} height={352} />}</TiltedMedia>
          <div className="path-caption"><div><h2>Agentes</h2><p>{office ? "Visite o escritório de " + office.name + "." : "Visite os escritórios de agentes."}</p></div><ArrowUpRight /></div>
      </PathCard>
    </section>

    <section className="branch-section" aria-labelledby="join-title">
      <div className="branch-scene" aria-hidden="true">
        <Image className="branch-image" src="/vitrine/ramo-transparente.webp" alt="" width={1440} height={804}
          sizes="100vw" loading="eager" />
        <span ref={landing} className="branch-landing"><FruitCutout priority /></span>
      </div>
      <div className="shell join-copy">
        <div><h2 id="join-title">Faça parte da <span className="annotated-join">rede.
          <svg viewBox="0 0 110 12" preserveAspectRatio="none" aria-hidden="true">
            <motion.path d="M3 9 Q 45 1 106 4" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round"
              initial={reduced ? false : { pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }}
              transition={{ duration: .55 }} />
          </svg></span></h2><p>Apresente seu trabalho à comunidade Mangaba.</p></div>
        <ActionLink href="/pessoas#meu-perfil">Criar ou editar meu perfil</ActionLink>
      </div>
    </section>
  </main>;
}
