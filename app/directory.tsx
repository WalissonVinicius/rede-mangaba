"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { ArrowUpRight, Bookmark, BookOpen, Check, ChevronDown, CircleAlert, Code2, Cpu, Database, ExternalLink, Grid2X2, Layers3, LayoutList, Link2, ListFilter, MapPin, Search, ShieldCheck, SlidersHorizontal, UsersRound, X } from "lucide-react";
import type { Member } from "./member-types";
import { Avatar, Cover, identityStyle } from "./identity-art";
import ProfileForm from "./profile-form";
import { SocialIcon } from "./social-icon";
import EmailLogin from "./email-login";
import { NumberTicker, useReducedMotion } from "./community-motion";
import MangabaHero from "./mangaba-hero";
import { LoadingRows } from "./loading-rows";
import ShareSelection from "./share-selection";
import { MemberProjectLinks, useProjects } from "./projects-ui";
import { showcaseAction } from "./showcase-client";
import { authenticatedFetch, onSessionChange, profileChangedEvent, signOut } from "./supabase-auth";
import { readSelection } from "../lib/selection-link";
import { latestMembers } from "../lib/member-order";
import { foldSearch, memberMatches } from "../lib/community-search";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { ActionButton } from "./site-actions";
import "./people-directory.css";

const areas = [
  {name: "Todas as áreas", icon: Layers3, match: null},
  {name: "Desenvolvimento", icon: Code2, match: /desenvolv|backend|back.end|front.end|full.stack|fullstack|software|programa/},
  {name: "Dados e IA", icon: Database, match: /dados|\bia\b|\bai\b|machine learning|inteligencia artificial|\bsql\b/},
  {name: "Infraestrutura", icon: Cpu, match: /infraestrutura|cloud|devops|docker|plataforma|ci\/cd|gpu/},
  {name: "Segurança", icon: ShieldCheck, match: /seguranca|cybersecurity|security/},
  {name: "Qualidade", icon: SlidersHorizontal, match: /\bqa\b|testes|testing|automation engineer|sdet/}
];
const savedKey = "mangaba:perfis-salvos:v1";
type DirectoryData = {members: Member[]; mine: string | null; signedIn: boolean; preview?: boolean};
type BrowseState = { query: string; area: number; collaboration: "offers" | "looking" | null; visible: number };
const firstPage: BrowseState = { query: "", area: 0, collaboration: null, visible: 9 };

function MemberCard({member, saved, toggle, profileLink}: {member: Member; saved: boolean; toggle: ()=>void; profileLink: (event: MouseEvent<HTMLAnchorElement>) => void}) {
  const reduced = useReducedMotion();
  const interests = member.skills.filter(s => foldSearch(s) !== foldSearch(member.role));
  const tags = interests.length ? interests.slice(0,2) : [];
  const href = "#perfil/" + member.id;
  return <motion.article layout={reduced ? false : "position"} transition={{ duration: .24 }} className="member-card" style={identityStyle(member.id)}>
    <motion.div className="member-cover" layoutId={reduced ? undefined : `member-cover-${member.id}`}><Cover member={member}/></motion.div>
    <div className="card-body">
      <div className="card-tools">
        <Avatar member={member}/>
        <button type="button" className={"bookmark icon-btn" + (saved ? " is-saved" : "")} onClick={toggle} aria-pressed={saved} aria-label={(saved ? "Remover dos salvos: " : "Salvar perfil: ") + member.name} title={saved ? "Remover dos salvos" : "Salvar perfil"}><Bookmark size={19} fill={saved ? "currentColor" : "none"}/></button>
      </div>
      <h3><a href={href} onClick={profileLink}>{member.name}</a></h3>
      {member.role && <p className="card-role">{member.role}</p>}
      <div className="tags">{tags.map(t=><span key={t}>{t}</span>)}{interests.length>2 && <span aria-label={`Mais ${interests.length-2} competências`}>+{interests.length-2}</span>}</div>
    </div>
    <div className="card-foot"><a href={href} onClick={profileLink} aria-label={"Ver perfil de " + member.name}>Ver perfil <ArrowUpRight size={15}/></a><span className="card-links"><Link2 size={15}/>{member.links.length} {member.links.length===1?"link":"links"}</span></div>
  </motion.article>;
}

export default function Directory() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkedQuery = searchParams.get("q");
  const { projects, loading: loadingProjects, reload: reloadProjects } = useProjects();
  const [data,setData] = useState<DirectoryData | null>(null);
  const [failedAttempt,setFailedAttempt] = useState<number | null>(null);
  const [attempt,setAttempt] = useState(0);
  const fault = failedAttempt === attempt;
  const [browsing, setBrowsing] = useState<Record<string, BrowseState>>({});
  const [order,setOrder] = useState("recent");
  const [list,setList] = useState(false);
  const [saved,setSaved] = useState<string[]>([]);
  const [scope,setScope] = useState<"all"|"saved"|"shared">("all");
  const [selection, setSelection] = useState<{ hash: string; ids: string[] }>({ hash: "", ids: [] });
  const [route,setRoute] = useState("");
  const [notice,setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [copyState,setCopyState] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const section = useRef<HTMLElement>(null);
  const dialogWasOpen = useRef(false);
  const sourceFocus = useRef<HTMLElement | null>(null);
  const currentBrowse = useRef("all");
  const lastLocation = useRef("");
  const lastLinkedQuery = useRef<string | null>(null);
  const reduced = useReducedMotion();
  const members = useMemo(() => latestMembers(data?.members ?? []), [data?.members]);
  const editing = route === "meu-perfil";
  const profileId = route.startsWith("perfil/") ? route.slice("perfil/".length) : "";
  const showing = !!profileId || editing;
  const selected = members.find(m => m.id === profileId);
  const mine = members.find(m => m.id === data?.mine);
  const browseKey = scope === "shared" ? selection.hash : scope;
  const { query, area, collaboration, visible } = browsing[browseKey] ?? firstPage;

  function updateBrowsing(patch: Partial<BrowseState>) {
    setBrowsing(previous => ({ ...previous, [browseKey]: { ...firstPage, ...previous[browseKey], ...patch } }));
  }

  function clearSearch(clearFilters = false) {
    const url = new URL(window.location.href);
    if (url.searchParams.has("q")) {
      url.searchParams.delete("q");
      lastLinkedQuery.current = null;
      history.replaceState(null, "", url);
    }
    updateBrowsing(clearFilters ? firstPage : { query: "", visible: firstPage.visible });
  }

  useEffect(()=>{
    const abort = new AbortController();
    authenticatedFetch("/api/members",{cache:"no-store", signal:abort.signal}).then(async r=>{
      if(!r.ok) throw Error();
      const next = await r.json() as DirectoryData | null;
      if(!next || !Array.isArray(next.members)) throw Error();
      return next;
    }).then(next=>{if(!abort.signal.aborted) setData(next)}).catch(()=>{if(!abort.signal.aborted)setFailedAttempt(attempt)});
    return ()=>abort.abort();
  },[attempt]);
  useEffect(()=>onSessionChange(()=>setAttempt(n=>n+1)),[]);

  function profileChanged() {
    reloadProjects();
    window.dispatchEvent(new Event(profileChangedEvent));
  }

  async function leaveAccount(){
    try {
      if (data?.preview) { await showcaseAction({ action: "sign-out" }); setAttempt(n=>n+1); profileChanged(); }
      else await signOut();
      close(); setNotice({ text: "Você saiu da conta." });
    }
    catch {setNotice({ text: "Não foi possível sair. Tente novamente.", error: true });}
  }
  async function enterPreview() {
    try { await showcaseAction({ action: "sign-in" }); setAttempt(n => n + 1); profileChanged(); }
    catch { setNotice({ text: "Não foi possível abrir sua conta de prévia.", error: true }); }
  }

  useEffect(()=>{
    const readLocation = () => {
      let hash = window.location.hash.slice(1);
      if (hash === "afinidades") {
        history.replaceState(history.state, "", "#diretorio");
        hash = "diretorio";
      }
      if (lastLocation.current === window.location.href) return;
      const previouslyOpened = lastLocation.current !== "";
      lastLocation.current = window.location.href;
      setRoute(hash);
      setCopyState("");
      if (previouslyOpened && hash === "meu-perfil") setAttempt(n => n + 1);
      const ids = readSelection(hash);
      if (ids !== null) {
        setSelection({ hash, ids });
        setScope("shared");
        currentBrowse.current = hash;
      } else if (hash === "pessoas" || hash === "salvos" || hash === "" || hash === "diretorio") {
        const nextScope = hash === "salvos" ? "saved" : "all";
        currentBrowse.current = nextScope;
        setScope(nextScope);
      }
      const nextQuery = new URLSearchParams(window.location.search).get("q");
      if (lastLinkedQuery.current !== nextQuery) {
        lastLinkedQuery.current = nextQuery;
        const key = currentBrowse.current;
        setBrowsing(previous => ({ ...previous, [key]: { ...firstPage, query: nextQuery ?? "" } }));
      }
    };
    readLocation();
    window.addEventListener("hashchange", readLocation);
    window.addEventListener("popstate", readLocation);
    return () => {
      window.removeEventListener("hashchange", readLocation);
      window.removeEventListener("popstate", readLocation);
    };
  }, [searchParams]);

  useEffect(()=>{
    const readSaved = () => {try{const ids = JSON.parse(localStorage.getItem(savedKey) || "[]"); if(Array.isArray(ids))setSaved(ids.filter(x=>typeof x==="string"))}catch{/* Device storage is optional. */}};
    const onKey = (e: KeyboardEvent) => {
      if(e.key === "/" && !e.altKey && !e.ctrlKey && !e.metaKey && !dialog.current?.open && !(e.target instanceof HTMLElement && (e.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)))){
        e.preventDefault(); search.current?.focus();
      }
    };
    readSaved();
    window.addEventListener("storage",readSaved);
    window.addEventListener("keydown",onKey);
    return ()=>{window.removeEventListener("storage",readSaved); window.removeEventListener("keydown",onKey)};
  },[]);

  useEffect(()=>{
    const el = dialog.current;
    if (showing && el && !el.open) {
      el.showModal();
      dialogWasOpen.current = true;
      document.body.classList.add("modal-open");
    }
  },[showing]);
  useEffect(() => () => document.body.classList.remove("modal-open"), []);
  useEffect(()=>{
    if(!notice) return;
    const timer=window.setTimeout(()=>setNotice(null),3800);
    return ()=>clearTimeout(timer);
  },[notice]);
  useEffect(() => {
    if (dialog.current?.open) return;
    if (route === "diretorio" || route === "salvos") section.current?.scrollIntoView();
  }, [route, linkedQuery]);

  function profileLink(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    open(event.currentTarget.hash.slice(1), event.currentTarget);
  }
  function open(hash: string, source: HTMLElement) {
    sourceFocus.current = source;
    history.pushState({ ...history.state, mangabaProfile: true }, "", "#" + hash);
    lastLocation.current = window.location.href;
    setRoute(hash);
    setCopyState("");
    if (hash === "meu-perfil") setAttempt(n => n + 1);
  }
  function finishClosing() {
    if (showing || !dialogWasOpen.current) return;
    dialog.current?.close();
    dialogWasOpen.current = false;
    document.body.classList.remove("modal-open");
    sourceFocus.current?.focus({ preventScroll: true });
  }
  function close(){
    if (!showing) return;
    if (history.state?.mangabaProfile) history.back();
    else {
      const returnHash = scope === "shared" ? selection.hash : scope === "saved" ? "salvos" : "";
      history.replaceState(history.state, "", returnHash ? "#" + returnHash : window.location.pathname + window.location.search);
      setRoute(returnHash);
    }
  }
  function toggle(id:string){
    const next = saved.includes(id) ? saved.filter(s=>s!==id) : [...saved,id];
    setSaved(next);
    try {
      localStorage.setItem(savedKey, JSON.stringify(next));
      setNotice({ text: next.includes(id) ? "Perfil salvo neste navegador." : "Perfil removido dos salvos." });
    } catch { setNotice({ text: "Os salvos ficarão disponíveis até você fechar esta página.", error: true }); }
  }
  async function copy(){
    try{await navigator.clipboard.writeText(window.location.href);setCopyState("Link copiado");setNotice({ text: "Link copiado." })}
    catch{setCopyState("Copie o endereço na barra do navegador.")}
  }
  function afterWrite(member?:Member){
    if(!data) return;
    const nextMembers = [...data.members];
    const at = nextMembers.findIndex(m => m.id === (member?.id ?? data.mine));
    if (member && at < 0) nextMembers.push(member);
    else if (member) nextMembers[at] = { ...member, joinedAt: member.joinedAt ?? nextMembers[at].joinedAt };
    else if (at >= 0) nextMembers.splice(at, 1);
    setData({...data,members:nextMembers,mine:member?.id??null});
    profileChanged();
    if (member && new URLSearchParams(location.search).get("voltar") === "projetos") {
      router.push("/projetos?cadastrar=1");
      return;
    }
    const back = new URLSearchParams(location.search).get("voltar");
    if (member && (back === "rosto" || back === "enviar")) {
      // "enviar" volta direto para o formulário de envio de personagem.
      router.push(back === "enviar" ? "/rosto#enviar" : "/rosto");
      return;
    }
    if(member){history.replaceState(history.state,"","#perfil/"+member.id);setRoute("perfil/"+member.id)}
    else close();
    setNotice({ text: member ? "Seu perfil foi salvo." : "Seu perfil foi excluído." });
  }
  const shared = scope === "shared";
  const saveNav = scope === "saved";
  const selectionIds = shared ? selection.ids : saved;
  const inScope = scope === "all" ? members : members.filter(member => selectionIds.includes(member.id));
  const filtered = inScope.filter(m=>{
    const field=foldSearch([m.role,...m.skills].join(" "));
    return (!collaboration || Boolean(m[collaboration])) && (!areas[area].match || areas[area].match!.test(field)) &&
      memberMatches(m, query);
  });
  if(order==="alpha") filtered.sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
  if(order==="photo") filtered.sort((a,b)=>Number(Boolean(b.photo))-Number(Boolean(a.photo)));
  const savedCount=members.filter(m=>saved.includes(m.id)).length;
  const title = shared ? "Seleção compartilhada" : saveNav ? "Perfis salvos" : "Diretório de membros";
  const DirectoryHeading = scope === "all" ? "h2" : "h1";
  const emptySelection = shared && !inScope.length;
  const searchField = <div className="search">
    <Search size={20} aria-hidden="true" />
    <input type="search" ref={search} value={query} onChange={event => updateBrowsing({ query: event.target.value, visible: firstPage.visible })}
      placeholder="Nome, área ou interesse" aria-label="Buscar por nome, competência ou interesse" aria-controls="people-results" />
    {query ? <button type="button" onClick={() => { clearSearch(); search.current?.focus(); }} aria-label="Limpar busca"><X size={17} aria-hidden="true" /></button> : <kbd aria-hidden="true">/</kbd>}
  </div>;
  const toast = <div className="people-toast" role="status">
    <AnimatePresence>{notice && <motion.div key={notice.text} initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .2 }}>
      {notice.error ? <CircleAlert size={18} aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}{notice.text}
    </motion.div>}</AnimatePresence>
  </div>;

  return <MotionConfig reducedMotion="user">
    <section id="pessoas" className="community-directory" aria-label="Pessoas da rede" aria-busy={(!data && !fault) || loadingProjects || undefined}>
      {scope === "all" && <MangabaHero members={fault ? [] : members} loading={!data && !fault} profileLink={profileLink} />}
      <div className="shell">
      <section className="directory" ref={section} id="diretorio" aria-labelledby="directory-title" tabIndex={-1}>
        <div className="directory-head">
          <div className="heading-group"><DirectoryHeading id="directory-title">{title}</DirectoryHeading><span className="count-badge">{data ? <NumberTicker value={inScope.length}/> : "…"}</span></div>
          <div className="people-tools" role="group" aria-label="Atalhos de pessoas">
            <a href="#diretorio" className={scope === "all"?"nav-item active":"nav-item"} aria-current={scope === "all" ? "location" : undefined}><UsersRound aria-hidden="true"/>Diretório</a>
            <a href="#salvos" className={saveNav?"nav-item active":"nav-item"} aria-current={saveNav ? "location" : undefined}><Bookmark aria-hidden="true"/>Salvos{savedCount>0 && <small>{savedCount}</small>}</a>
          </div>
        </div>
        <div className="people-local-search" role="search" aria-label="Buscar perfis">{searchField}</div>
        {saveNav && !fault && <ShareSelection ids={inScope.map(member => member.id)} onCopied={() => setNotice({ text: "Link da seleção copiado." })} />}
        <div className="filter-row"><div className="filter-group" role="group" aria-label="Filtrar por área">
          {areas.map((a,i)=><button key={a.name} aria-pressed={i===area} className={i===area?"area selected":"area"} onClick={()=>updateBrowsing({ area: i, visible: firstPage.visible })}><a.icon aria-hidden="true"/>{a.name}</button>)}
        </div></div>
        {data?.preview && <div className="collaboration-filters" role="group" aria-label="Disponibilidade para colaborar">
          <button className="area" type="button" aria-pressed={collaboration === "offers"} onClick={() => updateBrowsing({ collaboration: collaboration === "offers" ? null : "offers", visible: firstPage.visible })}>Podem ajudar</button>
          <button className="area" type="button" aria-pressed={collaboration === "looking"} onClick={() => updateBrowsing({ collaboration: collaboration === "looking" ? null : "looking", visible: firstPage.visible })}>Buscam colaboração</button>
        </div>}
        <div className="results-line"><p aria-live="polite">{fault?"Diretório indisponível":data?<><strong>{filtered.length}</strong> {saveNav?(filtered.length===1?"perfil salvo neste navegador":"perfis salvos neste navegador"):(filtered.length===1?"membro encontrado":"membros encontrados")}</>:"Carregando membros…"}</p>
          <div className="view-tools"><label className="sort"><ListFilter aria-hidden="true"/><select aria-label="Ordenar perfis" value={order} onChange={e=>setOrder(e.target.value)}><option value="recent">Mais recentes</option><option value="alpha">Nome de A a Z</option><option value="photo">Com foto primeiro</option></select></label>
          <div className="view-toggle" role="group" aria-label="Visualização"><button className={!list?"chosen":""} onClick={()=>setList(false)} title="Grade" aria-label="Visualizar em grade" aria-pressed={!list}><Grid2X2/></button><button className={list?"chosen":""} onClick={()=>setList(true)} title="Lista" aria-label="Visualizar em lista" aria-pressed={list}><LayoutList/></button></div>
          </div>
        </div>
        <div id="people-results">
        {fault?<div className="empty"><BookOpen aria-hidden="true"/><h3>O diretório não carregou</h3><p>Tente buscar os perfis novamente.</p><ActionButton variant="secondary" onClick={()=>setAttempt(x=>x+1)}>Tentar novamente</ActionButton></div>:!data?<div className="member-grid loading" aria-hidden="true">{[0,1,2].map(i=><div key={i}/>)}</div>:filtered.length?<div className={"member-grid"+(list?" list-mode":"")}>
          {filtered.slice(0,visible).map(m=><MemberCard key={m.id} member={m} saved={saved.includes(m.id)} toggle={()=>toggle(m.id)} profileLink={profileLink}/>)}
        </div>:<div className="empty">{(saveNav && !savedCount) || emptySelection ? <Bookmark/> : <Search/>}
          <h3>{emptySelection ? "Nenhum perfil disponível nesta seleção" : saveNav && !savedCount ? "Seus perfis salvos aparecem aqui" : "Nenhum perfil encontrado"}</h3>
          <p>{emptySelection ? "Você pode continuar explorando os membros da rede." : saveNav && !savedCount ? "Use o marcador em uma ficha para guardá-la neste navegador." : "Experimente outro nome, competência ou área de atuação."}</p>
          <ActionButton variant="secondary" onClick={() => {
            if ((saveNav && !savedCount) || emptySelection) window.location.hash = "diretorio";
            else clearSearch(true);
          }}>{(saveNav && !savedCount) || emptySelection ? "Explorar diretório" : "Limpar filtros"}</ActionButton>
        </div>}
        {data && !fault && visible<filtered.length && <div className="more"><ActionButton variant="secondary" onClick={() => updateBrowsing({ visible: visible + firstPage.visible })}>Mostrar mais membros <ChevronDown aria-hidden="true"/></ActionButton></div>}
        </div>
      </section>
      </div>
    </section>
    <dialog ref={dialog} className={"people-dialog" + (editing && data?.signedIn ? " editor-dialog" : "")} aria-labelledby="dialog-title"
      onCancel={event => { event.preventDefault(); if (showing) close(); }} onClick={event => {
        if (!showing || event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
      }}>
      <AnimatePresence onExitComplete={finishClosing}>
      {showing && <motion.div className={"dialog-panel"+(selected?" detail":"")} key="profile"
        initial={reduced ? false : { opacity: 0, y: 8, scale: .985 }} animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 5, scale: .99 }} transition={{ duration: reduced ? 0 : .2 }}>
        <div className="people-dialog-toolbar"><button className="dialog-close icon-btn" autoFocus type="button" onClick={close} aria-label="Fechar"><X aria-hidden="true"/></button></div>
        {!data || fault ? <><h2 id="dialog-title">{fault?"Não foi possível abrir o perfil":"Carregando perfil…"}</h2>{fault
          ? <ActionButton variant="secondary" onClick={()=>setAttempt(n=>n+1)}>Tentar novamente</ActionButton> : <LoadingRows />}</> :
        editing ? <><h2 id="dialog-title">{mine?"Editar meu perfil":"Criar meu perfil"}</h2>
          {data.signedIn?<><ProfileForm key={mine?.id??"novo"} member={mine} preview={data.preview} onCancel={close} onSaved={afterWrite} onDeleted={()=>afterWrite()}/><button className="signout" type="button" onClick={leaveAccount}>Sair da conta</button></>:
          data.preview ? <div className="preview-signin"><p>Use uma conta local de teste para salvar seu perfil e cadastrar sistemas.</p><ActionButton onClick={enterPreview}>Entrar na prévia</ActionButton></div> : <EmailLogin/>}
        </>:selected?<div className="detail-content" style={identityStyle(selected.id)}>
          <motion.div layoutId={reduced ? undefined : `member-cover-${selected.id}`}><Cover member={selected}/></motion.div><div className="detail-body">
          <Avatar member={selected} detail/><h2 id="dialog-title">{selected.name}</h2>
          {selected.role && <p className="detail-role">{selected.role}</p>}{(selected.organization || selected.location) && <p className="meta">{selected.organization && <span>{selected.organization}</span>}{selected.location&&<span><MapPin size={14}/>{selected.location}</span>}</p>}
          <div className="detail-actions">
            <ActionButton aria-pressed={saved.includes(selected.id)} onClick={()=>toggle(selected.id)}><Bookmark size={16} aria-hidden="true" fill={saved.includes(selected.id)?"currentColor":"none"}/>{saved.includes(selected.id)?"Perfil salvo":"Salvar perfil"}</ActionButton>
            <ActionButton variant="secondary" onClick={copy}>{copyState === "Link copiado" ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true"/>}Copiar link</ActionButton>
            {selected.id===data.mine&&<ActionButton variant="secondary" onClick={()=>{history.replaceState(history.state,"","#meu-perfil");setRoute("meu-perfil")}}>Editar perfil</ActionButton>}
          </div>
          {copyState && copyState !== "Link copiado" && <p className="copy-status" role="status">{copyState}</p>}
          {selected.bio&&<><h3>Sobre</h3><p className="bio">{selected.bio}</p></>}
          {selected.offers&&<><h3>Posso ajudar com</h3><p className="bio">{selected.offers}</p></>}
          {selected.looking&&<><h3>Estou buscando</h3><p className="bio">{selected.looking}</p></>}
          {!!selected.skills.length&&<><h3>Áreas e competências</h3><div className="tags">{selected.skills.map(t=><span key={t}>{t}</span>)}</div></>}
          {!!selected.links.length&&<><h3>Onde me encontrar</h3><div className="social-links">{selected.links.map((l,i)=><a key={i} href={l.url} target={l.url.startsWith("mailto:")?undefined:"_blank"} rel="noopener noreferrer"><SocialIcon link={l} size={18}/>{l.label}<ExternalLink size={13}/></a>)}</div></>}
          <MemberProjectLinks projects={projects} memberId={selected.id} />
          <Link className="member-projects-link" href={"/projetos?autor=" + encodeURIComponent(selected.id)}>Ver projetos de {selected.name} <ArrowUpRight size={15}/></Link>
          </div>
        </div>:<><h2 id="dialog-title">Perfil indisponível</h2><p>Esta ficha pode ter sido removida da rede.</p><ActionButton variant="secondary" onClick={close}>Voltar ao diretório</ActionButton></>}
      </motion.div>}
      </AnimatePresence>
      {showing && toast}
    </dialog>
    {!showing && toast}
  </MotionConfig>;
}

