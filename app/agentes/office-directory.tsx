"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";
import { useRef, useState } from "react";
import { filterOfficeDirectory, type OfficeDirectoryEntry } from "@/lib/community-search";

const groups = [
  { origin: "exemplo", id: "exemplos", label: "Exemplos brasileiros" },
  { origin: "publicado", id: "equipes", label: "Equipes publicadas" },
] as const;

function officeHref(room: OfficeDirectoryEntry, agent?: string) {
  const params = new URLSearchParams({ [room.origin === "exemplo" ? "exemplo" : "projeto"]: room.id });
  if (agent) params.set("agente", agent);
  return `/agentes?${params}#escritorio`;
}

export default function OfficeDirectory({ rooms, selectedExample }: { rooms: OfficeDirectoryEntry[]; selectedExample?: string }) {
  const [query, setQuery] = useState("");
  const [origin, setOrigin] = useState<OfficeDirectoryEntry["origin"] | "">("");
  const [team, setTeam] = useState("");
  const searchField = useRef<HTMLInputElement>(null);
  const teams = rooms.filter(room => !origin || room.origin === origin);
  const results = filterOfficeDirectory(rooms, { query, origin, team });
  const found = results.reduce((sum, { agents }) => sum + agents.length, 0);
  const filtered = Boolean(query || origin || team);
  const showingAgents = Boolean(query.trim() || team);

  function clear() {
    setQuery("");
    setOrigin("");
    setTeam("");
    searchField.current?.focus();
  }

  return <section className="office-directory" id="buscar-equipes" aria-labelledby="office-directory-title" data-agents={showingAgents || undefined}>
    <h2 id="office-directory-title">Buscar escritórios e agentes</h2>
    <form className="office-filters" role="search" aria-labelledby="office-directory-title" onSubmit={event => event.preventDefault()}>
      <label><span>Busca</span>
        <span className="office-input"><Search size={18} aria-hidden="true" />
          <input type="search" ref={searchField} value={query} placeholder="Nome, papel ou finalidade" maxLength={160}
            onChange={event => setQuery(event.target.value)} />
        </span>
      </label>
      <label><span>Origem</span>
        <select value={origin} onChange={event => {
          const next = event.target.value as typeof origin;
          setOrigin(next);
          if (next && !rooms.some(room => room.id === team && room.origin === next)) setTeam("");
        }}>
          <option value="">Todas</option>
          <option value="exemplo">Exemplos</option>
          <option value="publicado">Publicadas</option>
        </select>
      </label>
      <label><span>Equipe</span>
        <select value={team} onChange={event => setTeam(event.target.value)}>
          <option value="">Todas</option>
          {teams.map(room => <option key={room.id} value={room.id}>{room.title}</option>)}
        </select>
      </label>
    </form>
    <div className="office-filter-feedback">
      <p role="status">{filtered && (results.length ? <>{results.length} {results.length === 1 ? "escritório" : "escritórios"}
        {showingAgents && <> · {found} {found === 1 ? "agente" : "agentes"}</>}</> : "Nenhum escritório ou agente encontrado.")}</p>
      {filtered && <button type="button" className="btn btn-light" onClick={clear}>Limpar filtros</button>}
    </div>
    {groups.map(group => {
      const matches = results.filter(({ room }) => room.origin === group.origin);
      return matches.length ? <section className="office-published" data-origin={group.origin} id={group.id}
        key={group.id} aria-labelledby={`${group.id}-title`}>
        <h3 id={`${group.id}-title`}>{group.label}</h3>
        <ul className="office-gallery">{matches.map(({ room, agents }) => <li key={room.id}>
          <Link className="office-gallery-room" href={officeHref(room)} aria-current={room.id === selectedExample ? "page" : undefined}>
            <Image src={room.thumbnail} width={640} height={352} alt="" unoptimized />
            <div><strong>{room.title}</strong><span>{room.author} · {room.agents.length} {room.agents.length === 1 ? "agente" : "agentes"}</span>
              <p>{room.description}</p></div>
          </Link>
          {agents.length > 0 && <ul className="office-found-agents" aria-label={`Agentes de ${room.title}`}>
            {agents.map(agent => <li key={agent.id}><Link href={officeHref(room, agent.id)} prefetch={false}>
              <span><strong>{agent.name}</strong><small>{agent.role}</small></span><ArrowUpRight size={16} aria-hidden="true" />
            </Link></li>)}
          </ul>}
        </li>)}</ul>
      </section> : null;
    })}
  </section>;
}
