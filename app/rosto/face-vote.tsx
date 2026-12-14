"use client";
/* eslint-disable @next/next/no-img-element -- imagens enviadas pelos membros, servidas pela própria API */

import confetti from "canvas-confetti";
import dynamic from "next/dynamic";
import { ArrowDown, Check, Crown, Download, Handshake, Link2, RefreshCw, Trophy, Upload, Vote, X } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import ChromaGrid, { type ChromaItem } from "../bits/ChromaGrid";
import Counter from "../bits/Counter";
import { BlurFade } from "../blur-fade";
import { NumberTicker } from "../community-motion";
import { ActionButton, ActionLink } from "../site-actions";
import { authenticatedFetch, onSessionChange } from "../supabase-auth";
import {
  faceVote, prizes, rankCandidates, rewards, seedCandidates, type Candidate, type FaceVoteState, type Reward,
} from "@/lib/face-vote";
import { EntryForm } from "./entry-form";
import "./rosto.css";

const DomeGallery = dynamic(() => import("../bits/DomeGallery"), { ssr: false });

// Logo de quem dá o prêmio (iFood, Mangaba) ou um ícone quando não há marca.
function RewardMark({ reward }: { reward: Reward }) {
  const Icon = reward === "oficial" ? Crown : Handshake;
  return <span className="reward-mark" data-reward={reward}>
    {reward === "ifood" ? <img src="/rosto/premios/ifood.svg" alt="iFood" />
      : reward === "trial" ? <img src="/brand/mangaba-icon.png" alt="Mangaba AI" />
      : <Icon aria-hidden="true" />}
  </span>;
}
// "domingo, 13 de dezembro": o fechamento é à meia-noite do fim desse dia (horário de Brasília).
const closingDay = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" })
  .format(faceVote.closesAt - 60_000);
const closing = closingDay + ", à meia-noite";

// O personagem aberto vive no endereço (#gabo); #enviar abre o formulário de envio.
function subscribeHash(update: () => void) {
  addEventListener("hashchange", update);
  return () => removeEventListener("hashchange", update);
}
function subscribeClock(update: () => void) {
  const timer = setInterval(update, 20_000);
  return () => clearInterval(timer);
}

// Ordem sorteada a cada visita (na esfera, na grade e no pódio): ninguém fica sempre na frente.
// No servidor e na hidratação a semente é 0, para o HTML bater; depois vale a da visita.
const visitSeed = Math.random();
const noSubscribe = () => () => {};
function shuffled<T extends { id: string }>(items: T[], seed: number) {
  const rank = (id: string) => {
    let hash = Math.floor(seed * 2 ** 32);
    for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 0x9e3779b1);
    return (hash ^ hash >>> 15) >>> 0;
  };
  return [...items].sort((a, b) => rank(a.id) - rank(b.id));
}

function closeSheet() {
  if (!location.hash) return;
  history.replaceState(history.state, "", location.pathname + location.search);
  dispatchEvent(new HashChangeEvent("hashchange"));
}

function celebrate(accent: string) {
  confetti({
    particleCount: 150, spread: 80, startVelocity: 42, origin: { y: .62 }, zIndex: 40, disableForReducedMotion: true,
    colors: [accent, "#f59e26", "#fad44a", "#5ea34c", "#ed7042"],
  });
}

function useDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (open && element && !element.open) element.showModal();
    if (!open && element?.open) element.close();
  }, [open]);
  return ref;
}

export default function FaceVote({ simulate }: { simulate?: "aberta" | "encerrada" }) {
  const query = simulate ? "?fase=" + simulate : "";
  const [data, setData] = useState<FaceVoteState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState("");
  const hash = useSyncExternalStore(subscribeHash, () => location.hash, () => "");
  const minute = useSyncExternalStore(subscribeClock, () => Math.floor(Date.now() / 60_000), () => 0);
  const seed = useSyncExternalStore(noSubscribe, () => visitSeed, () => 0);
  const list = useMemo(() => shuffled(data?.candidates ?? seedCandidates, seed), [data, seed]);
  const open = list.find(item => "#" + item.id === hash) ?? null;
  const formOpen = hash === "#enviar";
  const sheet = useDialog(Boolean(open));
  const form = useDialog(formOpen);

  const load = useCallback(() => authenticatedFetch("/api/rosto" + query).then(async response => {
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    setData(body);
    setError("");
    return body as FaceVoteState;
  }).catch(cause => {
    setError(cause instanceof Error && cause.message ? cause.message : "Não foi possível carregar o concurso.");
    return null;
  }), [query]);

  useEffect(() => {
    load();
    return onSessionChange(load);
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  async function vote(candidate: Candidate) {
    setBusy(true);
    try {
      const response = await authenticatedFetch("/api/rosto" + query, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ candidate: candidate.id }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setData(body);
      closeSheet();
      celebrate(candidate.accent);
      setNotice(`Voto registrado em ${candidate.name}. Você pode trocar até ${closing}.`);
    } catch (cause) {
      setNotice(cause instanceof Error && cause.message ? cause.message : "Não foi possível registrar o voto.");
    } finally {
      setBusy(false);
    }
  }

  async function saved() {
    const first = !data?.draft?.entry;
    const next = await load();
    const mine = next?.candidates.find(item => item.mine);
    if (mine) location.hash = mine.id;
    if (mine && first) celebrate(mine.accent);
    setNotice(first ? "Personagem publicado! Agora é chamar a galera para votar." : "Alterações salvas.");
  }

  function copyLink(id: string) {
    navigator.clipboard.writeText(location.href).then(() => setCopied(id), () => setNotice("Copie o endereço na barra do navegador."));
  }

  const phase = data?.phase;
  const tally = data?.tally;
  const voters = data?.voters;
  const closed = phase === "encerrada" || phase === "oculta";
  const ranked = tally ? rankCandidates(list, tally) : list;
  const votesOf = (id: string) => tally?.[id] ?? 0;
  const podium = tally ? ranked.slice(0, prizes.length).filter(item => votesOf(item.id) > 0) : [];
  const winner = podium[0] ?? null;
  const votesLabel = (count: number) => count + (count === 1 ? " voto" : " votos");
  const myEntry = list.find(item => item.mine);
  const items: ChromaItem[] = ranked.map(item => {
    const place = podium.indexOf(item) + 1;
    return {
      id: item.id, image: item.cover, title: item.name, accent: item.accent,
      subtitle: tally ? votesLabel(votesOf(item.id)) : item.author ? "por " + item.author : item.tagline,
      selected: data?.mine === item.id,
      badge: place ? place + "º lugar" : data?.mine === item.id ? "Seu voto" : item.mine ? "Seu personagem" : undefined,
    };
  });
  const left = Math.max(0, faceVote.closesAt - minute * 60_000);
  const countdown = minute && phase === "aberta"
    ? [[Math.floor(left / 86_400_000), "dias"], [Math.floor(left / 3_600_000) % 24, "horas"], [Math.floor(left / 60_000) % 60, "min"]] as const
    : [];
  const sendLabel = myEntry ? "Editar meu personagem" : "Enviar meu personagem";
  const sendButton = (variant: "primary" | "secondary") => phase !== "aberta" ? null : data?.member
    ? <ActionButton variant={variant} onClick={() => { location.hash = "enviar"; }}>{sendLabel}</ActionButton>
    : <ActionLink variant={variant} href="/pessoas?voltar=enviar#meu-perfil">{data?.signedIn ? "Salvar perfil e enviar" : "Entrar e enviar"}</ActionLink>;

  function sheetAction(candidate: Candidate) {
    if (!data) return <p className="face-sheet-note">Carregando…</p>;
    if (tally) {
      return <p className="face-sheet-count"><Trophy size={18} aria-hidden="true" />
        {votesLabel(votesOf(candidate.id))} · {ranked.indexOf(candidate) + 1}º lugar</p>;
    }
    if (data.phase !== "aberta") return <p className="face-sheet-note">A votação não está aberta agora.</p>;
    if (!data.member) {
      return <div className="face-gate">
        <p>{data.signedIn ? "Salve seu perfil na Rede para votar." : "Só membros cadastrados votam. Entre e salve seu perfil."}</p>
        <ActionLink href="/pessoas?voltar=rosto#meu-perfil">{data.signedIn ? "Salvar meu perfil" : "Entrar para votar"}</ActionLink>
      </div>;
    }
    if (data.mine === candidate.id) {
      return <p className="face-mine"><Check size={18} aria-hidden="true" /> Este é o seu voto. Dá para trocar até {closing}.</p>;
    }
    return <ActionButton disabled={busy} onClick={() => vote(candidate)}>
      {data.mine ? "Trocar meu voto para " + candidate.name : "Votar em " + candidate.name}
    </ActionButton>;
  }

  const material = (candidate: Candidate, kind: string) => candidate.media.filter(item => item.kind === kind);

  return <>
    <section className="face-hero" aria-labelledby="face-title">
      <div className="shell face-hero-grid">
        <div className="face-copy">
          <p className="face-kicker"><span className="live-dot" aria-hidden="true" />
            {closed ? "Concurso encerrado" : phase === "aberta" ? "Concurso aberto · até domingo à meia-noite" : "Concurso da comunidade"}</p>
          <h1 id="face-title">{winner
            ? <><span className="face-highlight">{winner.name}</span> é o novo rosto da Mangaba</>
            : closed ? <>Concurso do <span className="face-highlight">rosto</span> da Mangaba</>
            : <>Quem vai ser o <span className="face-highlight">rosto</span> da Mangaba?</>}</h1>
          <div className="face-actions">
            <ActionLink href="#candidatos">{tally ? "Ver o placar" : "Ver os personagens"}</ActionLink>
            {sendButton("secondary")}
          </div>
          <div className="face-meta">
            {countdown.length > 0 && <div className="face-timer" role="timer"
              aria-label={`Faltam ${countdown[0][0]} dias, ${countdown[1][0]} horas e ${countdown[2][0]} minutos`}>
              <span className="face-timer-label">Fecha em</span>
              {/* React Bits Counter: cada dígito rola como num placar. */}
              <span className="face-timer-digits" aria-hidden="true">{countdown.map(([value, label], index) => <Fragment key={label}>
                {index > 0 && <i>:</i>}<span><Counter value={value} minDigits={2} fontSize={28} fontWeight={650} textColor="#fff4dc" />
                  <small>{label}</small></span></Fragment>)}</span>
            </div>}
            {/* Magic UI Avatar Circles: os rostos na disputa, empilhados. */}
            <a className="face-avatars" href="#candidatos">
              <span className="face-avatars-stack" aria-hidden="true">
                {list.slice(0, 5).map(item => <img key={item.id} src={item.cover} alt="" style={{ "--face-accent": item.accent } as CSSProperties} />)}
                {list.length > 5 && <b>+{list.length - 5}</b>}
              </span>
              <span className="face-avatars-text">
                <span><strong>{list.length}</strong> {list.length === 1 ? "personagem" : "personagens"}</span>
                {voters !== undefined && <span><strong><NumberTicker value={voters} /></strong> {voters === 1 ? "voto" : "votos"}</span>}
              </span>
            </a>
          </div>
          {error && <p className="face-error" role="alert">{error}</p>}
        </div>
        <div className="face-dome" aria-hidden="true">
          <DomeGallery images={list.map(item => ({ src: item.cover, alt: item.name }))} filler="/rosto/vaga.svg" center="/brand/mangaba-icon.png" minRadius={420} grayscale={false} overlayBlurColor="#fff6e6"
            segments={24} fit={0.62} imageBorderRadius="22px" openedImageBorderRadius="28px" openedImageWidth="300px" openedImageHeight="300px" />
          <span className="face-dome-hint">Arraste para girar <ArrowDown size={14} /></span>
        </div>
      </div>
    </section>

    {(phase === "aberta" || tally) && <section className="shell face-prizes" aria-labelledby="face-prizes-title">
      <BlurFade inView className="face-heading">
        <h2 id="face-prizes-title">{podium.length ? "O pódio" : "3 vencedores"}</h2>
        <p>{podium.length ? "Os mais votados pela comunidade." : "Prêmios para quem criou os 3 mais votados."}</p>
      </BlurFade>
      <ol className="face-podium">
        {prizes.map((prize, index) => {
          const place = podium[index];
          // Antes do resultado, cada lugar sorteia rostos diferentes da disputa. Com um só, fica o "?":
          // um rosto parado num degrau pareceria resultado combinado.
          const faces = list.filter((_, at) => at % prizes.length === index);
          const spin = faces.length > 1 ? [0, 1, 2, 3].map(step => faces[step % faces.length]) : [];
          return <li key={prize.place} data-place={prize.place} style={place ? { "--face-accent": place.accent } as CSSProperties : undefined}>
            {place
              ? <button type="button" className="face-podium-pick" onClick={() => { location.hash = place.id; }}>
                <img src={place.cover} alt="" /><strong>{place.name}</strong>
                <small>{[place.author && "por " + place.author, votesLabel(votesOf(place.id))].filter(Boolean).join(" · ")}</small>
              </button>
              : <span className="face-podium-spin" aria-hidden="true">
                {spin.map((item, step) => <img key={step} src={item.cover} alt="" style={{ animationDelay: -(step * 1.5 + index * .5) + "s" }} />)}
                <b>?</b>
              </span>}
            <div className="face-step">
              <span className="face-step-place" aria-label={prize.place + "º lugar"}>{prize.place}<small>º</small></span>
              <ul>{prize.rewards.map(reward => <li key={reward}><RewardMark reward={reward} /><span>{rewards[reward]}</span></li>)}</ul>
            </div>
          </li>;
        })}
      </ol>
    </section>}

    <section id="candidatos" className="shell face-candidates" aria-labelledby="face-candidates-title">
      <BlurFade inView className="face-heading">
        <h2 id="face-candidates-title">{tally ? "Placar final" : "Os personagens"}</h2>
        <p>{phase === "aberta" ? "Toque em um personagem para conhecer e votar." : "Toque em um personagem para conhecer."}</p>
      </BlurFade>
      {phase === "aberta" && <div className="face-send">
        <p><strong>{myEntry ? "Seu personagem está no ar." : "Tem um personagem?"}</strong>{" "}
          {myEntry ? "Dá para trocar imagens e textos até " + closing + "." : "Envie até " + closing + ", do celular ou do computador."}</p>
        {sendButton("primary")}
      </div>}
      {/* Antes do voto tudo fica colorido (no celular não existe mouse para revelar a cor);
          depois do voto os outros ficam em cinza e o escolhido continua colorido com a borda animada. */}
      <ChromaGrid items={items} className="face-grid" grayscale={data?.mine ? 1 : 0} dim={data?.mine ? 0.06 : 0}
        onSelect={item => { location.hash = item.id; }} />
    </section>

    {phase === "aberta" && <section className="shell face-rules" aria-label="Como funciona">
      <div><Upload aria-hidden="true" /><h3>Envie do jeito que der</h3>
        <p>Celular ou computador: imagem principal, fotos, vídeos de até 3 minutos e figurinhas. Um personagem por pessoa.</p></div>
      <div><Vote aria-hidden="true" /><h3>Um voto por pessoa</h3><p>Só quem tem perfil salvo na Rede vota, e dá para trocar até {closing}.</p></div>
      <div><RefreshCw aria-hidden="true" /><h3>Critério de desempate</h3>
        <p>Em caso de empate, fica na frente quem enviou primeiro.</p></div>
    </section>}

    {/* Só limpa o endereço quando a pessoa fecha (Esc ou X); se o endereço já mudou para outro painel, não mexe. */}
    <dialog ref={sheet} className="face-sheet" aria-labelledby="face-sheet-title"
      onClose={() => { if (list.some(item => "#" + item.id === location.hash)) closeSheet(); }}
      onClick={event => { if (event.target === event.currentTarget) closeSheet(); }}>
      {open && <article className="face-sheet-body" style={{ "--face-accent": open.accent } as CSSProperties}>
        <button className="face-sheet-close" type="button" onClick={closeSheet} aria-label="Fechar"><X size={20} /></button>
        <header className="face-profile">
          <div className="face-sheet-art"><img src={open.cover} alt={"Personagem " + open.name} /></div>
          <div className="face-profile-copy">
            <h2 id="face-sheet-title">{open.name}</h2>
            {open.author && <p className="face-author">por {open.author}</p>}
            <p className="face-sheet-tagline">{open.tagline}</p>
            {open.about && <p className="face-about">{open.about}</p>}
            {open.mine && phase === "aberta" && <button type="button" className="face-copy-link" onClick={() => { location.hash = "enviar"; }}>
              <Upload size={16} aria-hidden="true" /> Editar meu personagem</button>}
          </div>
        </header>
        {material(open, "imagem").length > 0 && <section className="face-material">
          <h3>Imagens</h3>
          <div className="face-gallery">{material(open, "imagem").map(item =>
            <a key={item.id} href={item.src} target="_blank" rel="noreferrer"><img src={item.src} alt={"Arte de " + open.name} loading="lazy" /></a>)}</div>
        </section>}
        {material(open, "video").length > 0 && <section className="face-material">
          <h3>Vídeos</h3>
          <div className="face-videos">{material(open, "video").map(item =>
            <video key={item.id} src={item.src} poster={item.poster} controls playsInline preload="none" aria-label={"Vídeo de " + open.name} />)}</div>
        </section>}
        {material(open, "figurinha").length > 0 && <section className="face-material">
          <h3>Figurinhas</h3>
          <div className="face-stickers">{material(open, "figurinha").map((item, index) =>
            <a key={item.id} href={item.src} download={`${open.name}-figurinha-${index + 1}.webp`} aria-label={"Baixar figurinha " + (index + 1)}>
              <img src={item.src} alt="" loading="lazy" /><Download size={15} aria-hidden="true" /></a>)}</div>
          <p className="face-sheet-note">Toque para baixar. Já estão no tamanho do WhatsApp.</p>
        </section>}
        <footer className="face-sheet-foot">
          {sheetAction(open)}
          <button className="face-copy-link" type="button" onClick={() => copyLink(open.id)}>
            {copied === open.id ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
            {copied === open.id ? "Link copiado" : "Copiar link deste personagem"}
          </button>
        </footer>
      </article>}
    </dialog>

    <dialog ref={form} className="face-sheet entry-sheet" aria-labelledby="entry-title" onClose={() => { if (location.hash === "#enviar") closeSheet(); load(); }}>
      {formOpen && <div className="face-sheet-body">
        <button className="face-sheet-close" type="button" onClick={closeSheet} aria-label="Fechar"><X size={20} /></button>
        <header className="entry-head">
          <h2 id="entry-title">{myEntry ? "Editar meu personagem" : "Enviar meu personagem"}</h2>
          <p>Tudo pode ser trocado até {closing}. Os arquivos sobem na hora; publique quando quiser.</p>
        </header>
        {data ? <EntryForm draft={data.draft} member={data.member} signedIn={data.signedIn} hosted={Boolean(data.hosted)} onSaved={saved} />
          : <p className="face-sheet-note">Carregando…</p>}
      </div>}
    </dialog>

    <p className={"toast" + (notice ? " visible" : "")} role="status">{notice}</p>
  </>;
}
