"use client";

import { Command } from "cmdk";
import { ArrowRight, Bot, PanelsTopLeft, Search, UsersRound, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { foldSearch, matchesTerms, type SearchEntry } from "../lib/community-search";
import { Avatar } from "./identity-art";
import { LoadingRows } from "./loading-rows";
import "./community-search.css";

const groups: SearchEntry["group"][] = ["Pessoas", "Projetos", "Agentes"];
const icons = { Pessoas: UsersRound, Projetos: PanelsTopLeft, Agentes: Bot };
const subscribeHydration = () => () => {};
type Feed = { entries: SearchEntry[]; partial?: boolean };

function useSearchFeed(url: string, run: number) {
  const [response, setResponse] = useState<{ run: number; feed: Feed }>();
  useEffect(() => {
    if (!run) return;
    const abort = new AbortController();
    fetch(url, { signal: abort.signal, cache: "no-store" }).then(async result => {
      if (!result.ok) throw Error();
      const feed = await result.json() as Feed;
      if (!Array.isArray(feed.entries)) throw Error();
      if (!abort.signal.aborted) setResponse({ run, feed });
    }).catch(() => { if (!abort.signal.aborted) setResponse({ run, feed: { entries: [], partial: true } }); });
    return () => abort.abort();
  }, [url, run]);
  return response?.run === run ? response.feed : undefined;
}

export function CommunitySearch() {
  const interactive = useSyncExternalStore(subscribeHydration, () => true, () => false);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const serial = useRef(0);
  const [run, setRun] = useState(0);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<SearchEntry["group"] | "Tudo">("Tudo");
  const router = useRouter();
  const people = useSearchFeed("/api/members?amostra=busca", run);
  const work = useSearchFeed("/api/busca", run);

  function openSearch() {
    if (!dialog.current || document.querySelector("dialog[open]")) return;
    setGroup("Tudo"); setQuery(""); setRun(++serial.current);
    dialog.current.showModal();
    input.current?.focus();
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== "k" || event.isComposing) return;
      if (document.querySelector("dialog[open]") && !dialog.current?.open) return;
      event.preventDefault();
      if (dialog.current?.open) dialog.current.close(); else openSearch();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  function visit(href: string) {
    dialog.current?.close();
    const next = new URL(href, location.origin);
    if (next.hash && next.pathname === location.pathname && next.search === location.search) location.assign(next.hash);
    else router.push(href);
  }
  const needle = foldSearch(query);
  const entries = [...(people?.entries ?? []), ...(work?.entries ?? [])].filter(entry =>
    (group === "Tudo" || entry.group === group) && (!needle || matchesTerms(entry.terms, needle)));
  function rank(entry: SearchEntry) {
    const title = foldSearch(entry.title);
    return title === needle ? 2 : Number(title.startsWith(needle));
  }
  if (needle) entries.sort((a, b) => rank(b) - rank(a));
  const resultGroups = [...new Set(entries.map(entry => entry.group))];
  const pending = (group !== "Pessoas" && !work) || ((group === "Tudo" || group === "Pessoas") && !people);
  const partial = (group !== "Pessoas" && work?.partial) || ((group === "Tudo" || group === "Pessoas") && people?.partial);
  const listHref = "/pessoas?" + new URLSearchParams({ q: query.trim() }) + "#diretorio";
  return <>
    <button className="community-search-trigger" type="button" disabled={!interactive} aria-label="Buscar na comunidade" aria-haspopup="dialog"
      aria-keyshortcuts="Control+k Meta+k" onClick={event => {
        event.currentTarget.focus({ preventScroll: true });
        openSearch();
      }}><Search size={18} aria-hidden="true" /><span>Buscar</span></button>
    <dialog className="community-search-dialog" ref={dialog} aria-labelledby="global-search-title"
      onClose={() => setRun(0)} onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <Command label="Busca na comunidade" shouldFilter={false} loop>
        <div className="search-topline"><h2 id="global-search-title">Buscar na comunidade</h2>
          <button className="search-close" type="button" aria-label="Fechar busca" onClick={() => dialog.current?.close()}><X size={19} /></button>
        </div>
        <div className="search-omnibox"><Search size={21} aria-hidden="true" /><Command.Input ref={input} value={query}
          onValueChange={setQuery} placeholder={groups.includes("Agentes") ? "Pessoa, projeto ou agente" : "Pessoa ou projeto"} maxLength={180}
          inputMode="search" enterKeyHint="go" aria-label="Pesquisar na comunidade" autoComplete="off" /></div>
        <div className="search-groups" role="group" aria-label="Onde buscar">{(["Tudo", ...groups] as const).map(item =>
          <button key={item} type="button" aria-pressed={group === item} onClick={() => { setGroup(item); input.current?.focus(); }}>{item}</button>)}</div>
        <Command.List label="Resultados da busca" className="search-hits">
          {resultGroups.map(key => {
            const matching = entries.filter(e => e.group === key);
            const Icon = icons[key];
            return <Command.Group key={key} heading={key}>{(group === "Tudo" ? matching.slice(0, needle ? 5 : 2) : matching).map(entry =>
              <Command.Item value={entry.href} key={entry.href} onSelect={() => visit(entry.href)}>
                {key === "Pessoas" ? <Avatar member={{ id: entry.href, name: entry.title, photo: entry.photo }} /> :
                  <span className={"search-result-icon " + (key === "Projetos" ? "project-icon" : "agent-icon")}><Icon size={18} /></span>}
                <span className="search-result-copy"><strong>{entry.title}</strong>{entry.detail && <small>{entry.detail}</small>}</span>
                <ArrowRight size={15} className="search-result-arrow" aria-hidden="true" />
              </Command.Item>)}</Command.Group>;
          })}
        </Command.List>
        {pending && <><p role="status" className="search-status">Carregando resultados…</p>{!entries.length && <LoadingRows />}</>}
        {!pending && !partial && !entries.length && <p role="status" className="search-status">Nenhum resultado. Tente outro nome ou competência.</p>}
        {partial && <div role="status" className="search-status">Parte da busca está indisponível. <button type="button" onClick={() => setRun(++serial.current)}>Tentar novamente</button></div>}
        {needle && (group === "Tudo" || group === "Pessoas") && <a href={listHref} className="search-directory-link"
          onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); visit(listHref); } }}>
          Ver no diretório de pessoas <ArrowRight size={15} aria-hidden="true" /></a>}
      </Command>
    </dialog>
  </>;
}
