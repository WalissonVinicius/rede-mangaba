"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, CircleUserRound, ExternalLink, House, PanelsTopLeft, UsersRound, Vote } from "lucide-react";
import { useEffect, useState } from "react";
import { LayoutGroup, motion, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { ActionLink } from "./site-actions";
import { CommunitySearch } from "./community-search";
import { Avatar } from "./identity-art";
import { authenticatedFetch, onSessionChange, profileChangedEvent } from "./supabase-auth";
import { facePhase } from "../lib/face-vote";

const navigation = [
  { section: "inicio", title: "Início", Icon: House },
  { section: "pessoas", title: "Pessoas", Icon: UsersRound },
  { section: "projetos", title: "Projetos", Icon: PanelsTopLeft },
  { section: "agentes", title: "Agentes", Icon: Bot },
  { section: "rosto", title: "Votação", Icon: Vote, live: true },
];

function Destinations({ path, dock = false }: { path: string; dock?: boolean }) {
  const reduced = useReducedMotion();
  // A votação entra no menu quando abre e sai sozinha uma semana depois do resultado.
  const voting = ["aberta", "encerrada"].includes(facePhase());
  return <nav className={dock ? "glass-dock" : "glass-nav"} aria-label="Navegação principal">
    <LayoutGroup id={dock ? "ilha" : "cabecalho"}>{navigation.filter(item => !item.live || voting).map(({ section, title, Icon, live }) => {
      const href = section === "inicio" ? "/" : "/" + section;
      const current = path === href || (href !== "/" && path.startsWith(href + "/"));
      return <Link key={section} href={href} className={live ? "destination destination-live" : "destination"} aria-current={current ? "page" : undefined}>
        {current && <motion.span className="destination-mark" aria-hidden="true"
          layoutId={reduced ? undefined : "destino"} transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
        <Icon size={17} aria-hidden="true"/>{live && <span className="live-dot" aria-hidden="true" />}<span>{title}</span>
      </Link>;
    })}</LayoutGroup>
  </nav>;
}

type HeaderAccount = { id: string; name?: string; photo?: string };

function HeaderProfile({ path }: { path: string }) {
  const [account, setAccount] = useState<HeaderAccount | null>(null);
  const href = path === "/pessoas" ? "#meu-perfil" : "/pessoas#meu-perfil";
  useEffect(() => {
    let request: AbortController | undefined;
    function load() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      authenticatedFetch("/api/members?amostra=conta", { signal: controller.signal })
        .then(response => response.ok ? response.json() : null)
        .then(data => { if (!controller.signal.aborted) setAccount(data?.account ?? null); })
        .catch(() => {});
    }
    load();
    const unsubscribe = onSessionChange(load);
    window.addEventListener(profileChangedEvent, load);
    return () => {
      request?.abort();
      unsubscribe();
      window.removeEventListener(profileChangedEvent, load);
    };
  }, []);

  if (!account?.name && !account?.photo) return <ActionLink href={href} className="header-profile">
    <CircleUserRound size={17} aria-hidden="true"/>Meu perfil
  </ActionLink>;
  const label = account.name ? "Meu perfil de " + account.name : "Meu perfil";
  return <Link href={href} className="header-profile header-profile-portrait" title={label} aria-label={label}>
    <Avatar member={{ ...account, name: account.name || "Minha conta" }} loading="eager" />
  </Link>;
}

export function SiteHeader() {
  const path = usePathname();
  const { scrollY } = useScroll();
  const [compact, setCompact] = useState(false);
  useMotionValueEvent(scrollY, "change", value => setCompact(value > 56));
  return <><header className="topbar site-header" data-compact={compact}>
    <a className="skip" href="#main-content">Pular para o conteúdo</a>
    <div className="shell bar-inner">
      <Link href="/" className="brand" aria-label="Rede Mangaba, início">
        <Image src="/brand/mangaba-logo.webp" width={148} height={28} unoptimized alt="Mangaba AI" />
      </Link>
      <span className="brand-divider" /><span className="community-label">Comunidade</span>
      <Destinations path={path}/>
      <CommunitySearch />
      <HeaderProfile path={path} />
    </div>
  </header><Destinations path={path} dock /></>;
}

export function SiteFooter() {
  return <footer className="community-footer">
    <div className="shell foot-inner">
      <span><Image src="/brand/mangaba-icon.png" alt="" width={23} height={23} unoptimized /> Comunidade Mangaba AI</span>
      <div className="foot-links">
        <a href="https://www.mangaba.ia.br/pt" target="_blank" rel="noopener noreferrer">Conheça a Mangaba <ExternalLink size={14} /></a>
        <a className="portfolio-link" href="https://www.walisson.dev/" target="_blank" rel="noopener noreferrer" aria-label="Criado por: Walisson Vinicius. Portfólio (abre em nova aba)">
          <Image src="/brand/walisson-wv.svg" alt="" width={26} height={26} unoptimized />
          <span className="portfolio-credit"><span>Criado por:</span><strong>Walisson Vinicius</strong></span>
        </a>
      </div>
    </div>
  </footer>;
}
