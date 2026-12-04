import { isLocalPreview, previewProjects, publishedSearchRooms } from "@/lib/local-community";
import { hostedRooms, hostedShowcase } from "@/lib/hosted-showcase";
import type { SearchEntry } from "@/lib/community-search";
import type { DeskAgent } from "@/lib/github-office";
import { exampleRoomHref, publicOffices } from "@/lib/public-offices";

export async function GET(request: Request) {
  const preview = isLocalPreview(request);
  const [catalog, published] = await Promise.all([preview ? null : hostedShowcase(), preview ? null : hostedRooms()]);
  const projects = catalog?.projects ?? previewProjects(null);
  const entries: SearchEntry[] = projects.map(p => ({
    group: "Projetos", title: p.name, detail: [p.category, p.author].filter(Boolean).join(" · "),
    href: "/projetos#projeto/" + encodeURIComponent(p.id), terms: [p.name, p.author, p.category, p.stage, p.description].join(" "),
  }));
  {
    const rooms = published ? projects.flatMap(item => published[item.id]
      ? [{ title: item.name, params: { projeto: item.id }, agents: published[item.id].office.agents }] : [])
      : publishedSearchRooms().map(row => ({ title: row.name, params: { projeto: row.id }, agents: JSON.parse(row.agents) as DeskAgent[] }));
    for (const example of publicOffices) {
      entries.push({ group: "Agentes", title: example.title, detail: example.author, href: exampleRoomHref(example.id),
        terms: [example.title, example.author, example.description, example.office.source.repo].join(" ") });
    }
    for (const room of [...rooms, ...publicOffices.map(example => ({ title: example.title, params: { exemplo: example.id }, agents: example.office.agents }))]) {
      for (const [i, agent] of room.agents.entries()) {
        const title = agent.name || "Agente " + (i + 1);
        const params = new URLSearchParams({ ...room.params, agente: agent.id });
        entries.push({ group: "Agentes", title, detail: room.title, href: "/agentes?" + params + "#escritorio",
          terms: [title, agent.role, room.title].join(" ") });
      }
    }
  }
  return Response.json({ entries }, { headers: { "Cache-Control": "private, no-store" } });
}
