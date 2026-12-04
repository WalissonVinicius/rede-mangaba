import type { Member } from "../app/member-types";

export type SearchEntry = {
  group: "Pessoas" | "Projetos" | "Agentes";
  title: string;
  detail: string;
  href: string;
  terms: string;
  photo?: string;
};

export const foldSearch = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function matchesTerms(terms: string, query: string) {
  const text = foldSearch(terms);
  return foldSearch(query).split(/\s+/).every(word => text.includes(word));
}

function memberTerms(member: Member) {
  return [member.name, member.role, member.organization, member.location, member.bio, member.offers, member.looking, ...member.skills].join(" ");
}

export function memberMatches(member: Member, query: string) {
  return matchesTerms(memberTerms(member), query);
}

export function personEntry(member: Member): SearchEntry {
  return { group: "Pessoas", title: member.name, detail: member.role || member.location,
    photo: member.photo, href: "/pessoas#perfil/" + encodeURIComponent(member.id), terms: memberTerms(member) };
}

export type OfficeDirectoryEntry = {
  id: string;
  origin: "exemplo" | "publicado";
  title: string;
  author: string;
  description: string;
  repository: string;
  category?: string;
  thumbnail: string;
  agents: { id: string; name: string; role: string }[];
};

export function filterOfficeDirectory(rooms: OfficeDirectoryEntry[], { query, origin, team }: {
  query: string; origin: OfficeDirectoryEntry["origin"] | ""; team: string;
}) {
  const term = query.trim();
  return rooms.flatMap(room => {
    if ((origin && room.origin !== origin) || (team && room.id !== team)) return [];
    const purpose = [room.title, room.author, room.description, room.repository, room.category].join(" ");
    const agents = term ? room.agents.filter(agent => matchesTerms(`${purpose} ${agent.name} ${agent.role}`, term)) : team ? room.agents : [];
    if (term && !agents.length && !matchesTerms(purpose, term)) return [];
    return [{ room, agents }];
  });
}
