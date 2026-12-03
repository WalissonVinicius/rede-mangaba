"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Bookmark, BookOpen, Check, ChevronDown, CircleUserRound, Code2, Cpu, Database, ExternalLink, Flower2, Grid2X2, Layers3, LayoutList, Link2, ListFilter, MapPin, Plus, Search, ShieldCheck, SlidersHorizontal, Sprout, UsersRound, X } from "lucide-react";
import type { Member } from "./member-types";
import { Avatar, Cover, identityStyle } from "./identity-art";
import ProfileForm from "./profile-form";
import { SocialIcon } from "./social-icon";
import EmailLogin from "./email-login";
import { authenticatedFetch, onSessionChange, signOut } from "./supabase-auth";

const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const areas = [
  {name: "Todas as áreas", icon: Layers3, match: null},
  {name: "Desenvolvimento", icon: Code2, match: /desenvolv|backend|back.end|front.end|full.stack|fullstack|software|programa/},
  {name: "Dados e IA", icon: Database, match: /dados|\bia\b|\bai\b|machine learning|inteligencia artificial|\bsql\b/},
  {name: "Infraestrutura", icon: Cpu, match: /infraestrutura|cloud|devops|docker|plataforma|ci\/cd|gpu/},
  {name: "Segurança", icon: ShieldCheck, match: /seguranca|cybersecurity|security/},
  {name: "Qualidade", icon: SlidersHorizontal, match: /\bqa\b|testes|testing|automation engineer|sdet/}
];
const savedKey = "mangaba:perfis-salvos:v1";
type DirectoryData = {members: Member[]; mine: string | null; signedIn: boolean};

function MemberCard({member, saved, toggle, open}: {member: Member; saved: boolean; toggle: ()=>void; open: ()=>void}) {
  const interests = member.skills.filter(s => normalize(s) !== normalize(member.role));
  const tags = interests.length ? interests.slice(0,2) : [];
  return <article className="member-card" style={identityStyle(member.id)}>
    <Cover member={member}/>
    <div className="card-body">
      <div className="card-tools">
        <Avatar member={member}/>
        <button type="button" className={"bookmark icon-btn" + (saved ? " is-saved" : "")} onClick={toggle} aria-pressed={saved} aria-label={(saved ? "Remover dos salvos: " : "Salvar perfil: ") + member.name} title={saved ? "Remover dos salvos" : "Salvar perfil"}><Bookmark size={19} fill={saved ? "currentColor" : "none"}/></button>
      </div>
      <h3><a href={"#perfil/"+member.id} onClick={e=>{if(!e.ctrlKey && !e.metaKey && !e.shiftKey){e.preventDefault(); open()}}}>{member.name}</a></h3>
      {member.role && <p className="card-role">{member.role}</p>}
      <div className="tags">{tags.map(t=><span key={t}>{t}</span>)}{interests.length>2 && <span aria-label={`Mais ${interests.length-2} competências`}>+{interests.length-2}</span>}</div>
    </div>
    <div className="card-foot"><button type="button" onClick={open}>Ver perfil <ArrowUpRight size={15}/></button><span className="card-links"><Link2 size={15}/>{member.links.length} {member.links.length===1?"link":"links"}</span></div>
  </article>;
}

export default function Directory() {
  const [data,setData] = useState<DirectoryData | null>(null);
  const [fault,setFault] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const [query,setQuery] = useState("");
  const [area,setArea] = useState(0);
  const [order,setOrder] = useState("photo");
  const [visible,setVisible] = useState(9);
  const [list,setList] = useState(false);
  const [saved,setSaved] = useState<string[]>([]);
  const [scope,setScope] = useState<"all"|"saved">("all");
  const [route,setRoute] = useState("");
  const [notice,setNotice] = useState("");
  const [copyState,setCopyState] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const section = useRef<HTMLElement>(null);
  const openedHere = useRef(false);
  const members = data?.members ?? [];
  const editing = route === "meu-perfil";
  const profileId = route.startsWith("perfil/") ? route.slice("perfil/".length) : "";
  const showing = !!profileId || editing;
  const selected = members.find(m => m.id === profileId);
  const mine = members.find(m => m.id === data?.mine);

  useEffect(()=>{
    const abort = new AbortController();
    setFault(false);
    authenticatedFetch("/api/members",{cache:"no-store", signal:abort.signal}).then(async r=>{
      if(!r.ok) throw Error();
      const next = await r.json() as DirectoryData | null;
      if(!next || !Array.isArray(next.members)) throw Error();
      return next;
    }).then(next=>{if(!abort.signal.aborted) setData(next)}).catch(()=>{if(!abort.signal.aborted)setFault(true)});
    return ()=>abort.abort();
  },[attempt]);
  useEffect(()=>onSessionChange(()=>setAttempt(n=>n+1)),[]);

  async function leaveAccount(){
    try {await signOut(); close(); setNotice("Você saiu da conta.")}
    catch {setNotice("Não foi possível sair. Tente novamente.")}
  }

  useEffect(()=>{
    const readHash = () => {
      const hash = window.location.hash.slice(1);
      setRoute(hash);
      setCopyState("");
      if(hash==="salvos" || hash==="" || hash==="diretorio"){
        setScope(hash==="salvos"?"saved":"all");
      }
    };
    const readSaved = () => {try{const ids = JSON.parse(localStorage.getItem(savedKey) || "[]"); if(Array.isArray(ids))setSaved(ids.filter(x=>typeof x==="string"))}catch{/* Device storage is optional. */}};
    const onKey = (e: KeyboardEvent) => {
      if(e.key === "/" && !e.altKey && !e.ctrlKey && !e.metaKey && !dialog.current?.open && !(e.target instanceof HTMLElement && (e.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)))){
        e.preventDefault(); search.current?.focus();
      }
    };
    readHash(); readSaved();
    window.addEventListener("hashchange",readHash);
    window.addEventListener("storage",readSaved);
    window.addEventListener("keydown",onKey);
    return ()=>{window.removeEventListener("hashchange",readHash); window.removeEventListener("storage",readSaved); window.removeEventListener("keydown",onKey)};
  },[]);

  useEffect(()=>{
    const el = dialog.current;
    if(showing && el && !el.open){el.showModal(); document.body.classList.add("modal-open")}
    if(!showing && el?.open){el.close(); document.body.classList.remove("modal-open")}
    return ()=>document.body.classList.remove("modal-open");
  },[showing]);
  useEffect(()=>{
    if(!notice) return;
    const timer=window.setTimeout(()=>setNotice(""),3800);
    return ()=>clearTimeout(timer);
  },[notice]);

  function navigate(to: "all"|"saved"){
    setScope(to); setArea(0); setQuery(""); setVisible(9);
    window.location.hash = to==="saved"?"salvos":"diretorio";
    section.current?.scrollIntoView({behavior:"instant",block:"start"});
  }
  function open(hash: string){openedHere.current=true; window.location.hash=hash}
  function close(){
    if(openedHere.current){openedHere.current=false; history.back()}
    else {history.replaceState(null,"",scope==="saved"?"#salvos":window.location.pathname); setRoute(scope==="saved"?"salvos":"")}
  }
  function toggle(id:string){
    const next = saved.includes(id) ? saved.filter(s=>s!==id) : [...saved,id];
    setSaved(next);
    try{localStorage.setItem(savedKey,JSON.stringify(next))}catch{setNotice("Os salvos ficarão disponíveis até você fechar esta página.")}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(window.location.href);setCopyState("Link copiado")}
    catch{setCopyState("Copie o endereço na barra do navegador.")}
  }
  function afterWrite(member?:Member){
    if(!data) return;
    const nextMembers=data.members.filter(m=>m.id!==(member?.id ?? data.mine));
    const at=data.members.findIndex(m=>m.id===member?.id);
    if(member) nextMembers.splice(at<0?0:at,0,member);
    setData({...data,members:nextMembers,mine:member?.id??null});
    if(member){history.replaceState(null,"","#perfil/"+member.id);setRoute("perfil/"+member.id)}
    else close();
    setNotice(member?"Seu perfil foi salvo.":"Seu perfil foi excluído.");
  }
  const inScope = scope==="saved"?members.filter(m=>saved.includes(m.id)):members;
  const needle = normalize(query.trim());
  const filtered = inScope.filter(m=>{
    const field=normalize([m.role,...m.skills].join(" "));
    return (!areas[area].match || areas[area].match!.test(field)) &&
      (!needle || normalize([m.name,m.role,m.organization,m.location,m.bio,...m.skills].join(" ")).includes(needle));
  });
  if(order==="alpha") filtered.sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
  if(order==="photo") filtered.sort((a,b)=>Number(Boolean(b.photo))-Number(Boolean(a.photo)));
  const portraits = members.filter(m=>m.photo).slice(0,3);
  const savedCount=members.filter(m=>saved.includes(m.id)).length;
  const saveNav=scope==="saved";
  const total=data?.members.length;
  const title=saveNav?"Perfis salvos":"Diretório de membros";

  return <>
    <a className="skip" href="#diretorio">Pular para o diretório</a>
    <header className="topbar"><div className="shell bar-inner">
      <a className="brand" href="/" aria-label="Mangaba AI, início"><img src="/brand/mangaba-logo.webp" width="148" height="28" alt="Mangaba AI"/></a>
      <span className="brand-divider"/><span className="community-label">Comunidade</span>
      <nav aria-label="Navegação principal">
        <button className={!saveNav?"nav-item active":"nav-item"} onClick={()=>navigate("all")} aria-current={!saveNav?"page":undefined}><UsersRound/>Diretório</button>
        <button className={saveNav?"nav-item active":"nav-item"} onClick={()=>navigate("saved")} aria-current={saveNav?"page":undefined}><Bookmark/>Salvos{savedCount>0 && <small>{savedCount}</small>}</button>
      </nav>
      <button className="btn btn-primary header-cta" onClick={()=>open("meu-perfil")}>{mine?<CircleUserRound/>:<Plus/>}{mine?"Meu perfil":"Criar meu perfil"}</button>
    </div></header>

    <main className="shell">
      <section className="hero" aria-labelledby="hero-title">
        <img src="/brand/mangabeira.webp" alt="" className="hero-art" fetchPriority="high" width="1536" height="1024"/>
        <div className="hero-copy">
          <h1 id="hero-title">Rede de <em>conexões.</em></h1>
          <p>Encontre quem compartilha seus interesses em tecnologia e IA na comunidade Mangaba.</p>
          <div className="hero-count">
            <span className="mini-stack" aria-hidden="true">{portraits.length
              ? portraits.map(m=><Avatar key={m.id} member={m}/>)
              : <><span><Sprout/></span><span><Flower2/></span><span><Code2/></span></>}</span>
            <span>{total==null?"Pessoas da comunidade":<><strong>{total}</strong> {total===1?"pessoa na rede":"pessoas na rede"}</>}</span>
          </div>
        </div>
      </section>

      <section className="directory" ref={section} id="diretorio" aria-labelledby="directory-title">
        <div className="directory-head">
          <div className="heading-group"><h2 id="directory-title">{title}</h2><span className="count-badge">{data ? inScope.length : "…"}</span></div>
          <label className="search"><Search size={19}/><input type="search" ref={search} value={query} onChange={e=>{setQuery(e.target.value);setVisible(9)}} placeholder="Buscar nome ou competência" aria-label="Buscar nome ou competência"/>{query?<button type="button" onClick={()=>{setQuery("");search.current?.focus()}} aria-label="Limpar busca"><X size={15}/></button>:<kbd>/</kbd>}</label>
        </div>
        <div className="filter-row"><div className="filter-group" role="group" aria-label="Filtrar por área">
          {areas.map((a,i)=><button key={a.name} aria-pressed={i===area} className={i===area?"area selected":"area"} onClick={()=>{setArea(i);setVisible(9)}}><a.icon/>{a.name}</button>)}
        </div></div>
        <div className="results-line"><p aria-live="polite">{fault?"Diretório indisponível":data?<><strong>{filtered.length}</strong> {saveNav?(filtered.length===1?"perfil salvo neste navegador":"perfis salvos neste navegador"):(filtered.length===1?"membro encontrado":"membros encontrados")}</>:"Carregando membros…"}</p>
          <div className="view-tools"><label className="sort"><ListFilter/><select aria-label="Ordenar perfis" value={order} onChange={e=>setOrder(e.target.value)}><option value="original">Ordem da rede</option><option value="alpha">Nome de A a Z</option><option value="photo">Com foto primeiro</option></select><ChevronDown className="chev"/></label>
          <div className="view-toggle" role="group" aria-label="Visualização"><button className={!list?"chosen":""} onClick={()=>setList(false)} title="Grade" aria-label="Visualizar em grade" aria-pressed={!list}><Grid2X2/></button><button className={list?"chosen":""} onClick={()=>setList(true)} title="Lista" aria-label="Visualizar em lista" aria-pressed={list}><LayoutList/></button></div>
          </div>
        </div>
        {fault?<div className="empty"><BookOpen/><h3>O diretório não carregou</h3><p>Tente buscar os perfis novamente.</p><button className="btn btn-light" onClick={()=>setAttempt(x=>x+1)}>Tentar novamente</button></div>:!data?<div className="member-grid loading" aria-hidden="true">{[0,1,2].map(i=><div key={i}/>)}</div>:filtered.length?<div className={"member-grid"+(list?" list-mode":"")}>
          {filtered.slice(0,visible).map(m=><MemberCard key={m.id} member={m} saved={saved.includes(m.id)} toggle={()=>toggle(m.id)} open={()=>open("perfil/"+m.id)}/>)}
        </div>:<div className="empty">{saveNav && !savedCount?<Bookmark/>:<Search/>}<h3>{saveNav&&!savedCount?"Seus perfis salvos aparecem aqui":"Nenhum perfil encontrado"}</h3><p>{saveNav&&!savedCount?"Use o marcador em uma ficha para guardá-la neste navegador.":"Experimente outro nome, competência ou área de atuação."}</p><button className="btn btn-light" onClick={()=>saveNav&&!savedCount?navigate("all"):(setQuery(""),setArea(0))}>{saveNav&&!savedCount?"Explorar diretório":"Limpar filtros"}</button></div>}
        {data && !fault && visible<filtered.length && <div className="more"><button className="btn btn-light" onClick={()=>setVisible(n=>n+9)}>Mostrar mais membros <ChevronDown/></button></div>}
      </section>
    </main>
    <footer>
      <div className="shell foot-inner">
        <span><img src="/brand/mangaba-icon.png" alt="" width="23" height="23"/> Comunidade Mangaba AI</span>
        <div className="foot-links">
          <a href="https://www.mangaba.ia.br/pt" target="_blank" rel="noopener noreferrer">Conheça a Mangaba <ExternalLink size={14}/></a>
          <a className="portfolio-link" href="https://www.walisson.dev/" target="_blank" rel="noopener noreferrer" aria-label="Criado por: Walisson Vinicius. Portfólio (abre em nova aba)">
            <Image src="/brand/walisson-wv.svg" alt="" width={26} height={26} unoptimized />
            <span className="portfolio-credit">
              <span>Criado por:</span>
              <strong>Walisson Vinicius</strong>
            </span>
          </a>
        </div>
      </div>
    </footer>

    <dialog ref={dialog} className={editing && data?.signedIn ? "editor-dialog" : undefined} aria-labelledby="dialog-title" onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget){const b=e.currentTarget.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()}}}>
      {showing && <div className={"dialog-panel"+(selected?" detail":"")}>
        <button className="dialog-close icon-btn" autoFocus type="button" onClick={close} aria-label="Fechar"><X/></button>
        {!data || fault ? <><h2 id="dialog-title">{fault?"Não foi possível abrir o perfil":"Carregando perfil…"}</h2>{fault&&<button className="btn btn-light" onClick={()=>setAttempt(n=>n+1)}>Tentar novamente</button>}</> :
        editing ? <><h2 id="dialog-title">{mine?"Editar meu perfil":"Criar meu perfil"}</h2>
          {data.signedIn?<><ProfileForm key={mine?.id??"novo"} member={mine} onCancel={close} onSaved={afterWrite} onDeleted={()=>afterWrite()}/><button className="signout" type="button" onClick={leaveAccount}>Sair da conta</button></>:
          <EmailLogin/>}
        </>:selected?<div className="detail-content" style={identityStyle(selected.id)}>
          <Cover member={selected}/><div className="detail-body">
          <Avatar member={selected} detail/><h2 id="dialog-title">{selected.name}</h2>
          {selected.role && <p className="detail-role">{selected.role}</p>}{(selected.organization || selected.location) && <p className="meta">{selected.organization && <span>{selected.organization}</span>}{selected.location&&<span><MapPin size={14}/>{selected.location}</span>}</p>}
          {selected.bio&&<><h3>Sobre</h3><p className="bio">{selected.bio}</p></>}
          {!!selected.skills.length&&<><h3>Áreas e competências</h3><div className="tags">{selected.skills.map(t=><span key={t}>{t}</span>)}</div></>}
          {!!selected.links.length&&<><h3>Onde me encontrar</h3><div className="social-links">{selected.links.map((l,i)=><a key={i} href={l.url} target={l.url.startsWith("mailto:")?undefined:"_blank"} rel="noopener noreferrer"><SocialIcon link={l} size={18}/>{l.label}<ExternalLink size={13}/></a>)}</div></>}
          <div className="detail-actions"><button className="btn btn-primary" aria-pressed={saved.includes(selected.id)} onClick={()=>toggle(selected.id)}><Bookmark fill={saved.includes(selected.id)?"currentColor":"none"}/>{saved.includes(selected.id)?"Perfil salvo":"Salvar perfil"}</button><button className="btn btn-light" onClick={copy}>{copyState==="Link copiado"?<Check/>:<Link2/>}{copyState==="Link copiado"?copyState:"Copiar link"}</button>{selected.id===data.mine&&<button className="btn btn-light" onClick={()=>{history.replaceState(null,"","#meu-perfil");setRoute("meu-perfil")}}>Editar perfil</button>}</div>
          {copyState && <p className="copy-status" role="status">{copyState}</p>}</div>
        </div>:<><h2 id="dialog-title">Perfil indisponível</h2><p>Esta ficha pode ter sido removida da rede.</p><button className="btn btn-light" onClick={close}>Voltar ao diretório</button></>}
      </div>}
    </dialog>
    <div className={notice?"toast visible":"toast"} role="status">{notice}</div>
  </>;
}

