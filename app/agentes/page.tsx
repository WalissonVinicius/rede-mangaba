import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { discoverOffice, exampleOffice, type DeskAgent, type Harness, type Office } from "@/lib/github-office";
import { isLocalPreview, previewProjects, previewViewer, publishedOffice, publishedSearchRooms } from "@/lib/local-community";
import { hostedRooms, hostedShowcase } from "@/lib/hosted-showcase";
import { localizeOffice } from "@/lib/office-language";
import { exampleOfficeHref, loadExampleOffice } from "@/lib/office-example";
import { publicOffices } from "@/lib/public-offices";
import type { OfficeDirectoryEntry } from "@/lib/community-search";
import { OfficeEntrance, OfficePublish, OfficeRoom } from "./office";
import OfficeDirectory from "./office-directory";
import "./office.css";

export const metadata = { title: "Agentes · Rede Mangaba" };

export default async function AgentsPage({ searchParams }: PageProps<"/agentes">) {
  const request = { headers: await headers() };
  const preview = isLocalPreview(request);
  const params = await searchParams;
  const repo = typeof params.repositorio === "string" ? params.repositorio : "";
  const harness: Harness | undefined = params.harness === "crewai" || params.harness === "claude" ? params.harness : undefined;
  const [catalog, rooms] = await Promise.all([
    preview ? null : hostedShowcase(), preview ? null : hostedRooms(),
  ]);
  const projects = catalog?.projects ?? previewProjects(previewViewer(request));
  const project = typeof params.projeto === "string" ? projects.find(item => item.id === params.projeto) : undefined;
  if (params.projeto && !project) notFound();
  const agent = typeof params.agente === "string" ? params.agente : undefined;
  const legacyExample = !project && (repo === exampleOffice || (params.exemplo === "1" && agent?.startsWith("crews/job-posting/")));
  const addressedExample = params.exemplo === "1" ? publicOffices[0] : publicOffices.find(item => item.id === params.exemplo);
  if (params.exemplo && !project && !legacyExample && !addressedExample) notFound();
  const allowedDraft = Boolean(repo && !legacyExample && !addressedExample && (!preview || !project || project.mine));
  const offices = new Map(projects.filter(item => item.office).map(item => [item.id, item]));
  const published = project && (rooms ? rooms[project.id] : publishedOffice(project.id));
  const listedRooms = rooms ? Object.entries(rooms).map(([id, published]) => ({
    id, repository: `${published.office.source.owner}/${published.office.source.repo}`, agents: published.office.agents,
  })) : publishedSearchRooms().map(row => ({ ...row, agents: JSON.parse(row.agents) as DeskAgent[] }));
  let draft: Office | undefined;
  let error = "";
  if (allowedDraft) {
    try {
      draft = await discoverOffice(repo, harness);
    } catch (cause) {
      error = cause instanceof Error && /^(O GitHub|Não foi|Arquivo|Formato|Esse repositório|Essa pasta|Cole um link)/.test(cause.message)
        ? cause.message : "Não foi possível concluir a leitura dos arquivos. Confira a configuração dos agentes ou tente novamente.";
    }
  }
  const sameSource = draft && published && draft.commit === published.office.commit &&
    draft.source.owner === published.office.source.owner && draft.source.repo === published.office.source.repo &&
    draft.source.folder === published.office.source.folder && harness === published.harness;
  const [localizedDraft, localizedPublished] = await Promise.all([
    draft && localizeOffice(draft),
    published && (sameSource ? undefined : localizeOffice(published.office)),
  ]);
  const showExamples = !project && !localizedDraft;
  const roomDirectory: OfficeDirectoryEntry[] = showExamples ? [
    ...publicOffices.map(item => ({ id: item.id, origin: "exemplo" as const, title: item.title, author: item.author,
      description: item.description, repository: item.github, thumbnail: "/api/showcase/office?exemplo=" + item.id,
      agents: item.office.agents.map(({ id, name, role }) => ({ id, name, role })) })),
    ...listedRooms.flatMap(row => {
      const item = offices.get(row.id);
      if (!item?.office) return [];
      const agents = row.agents.map(({ id, name, role }, index) => ({ id, name: name || `Agente ${index + 1}`, role }));
      return [{ id: item.id, origin: "publicado" as const, title: item.name, author: item.author, agents,
        description: item.description, repository: row.repository ? "https://github.com/" + row.repository : "", category: item.category,
        thumbnail: "/api/showcase/office?" + new URLSearchParams({ projeto: item.id, revisao: item.office.revision ?? "" }) }];
    }),
  ] : [];
  const sample = showExamples && !legacyExample ? addressedExample ?? publicOffices[0] : undefined;
  const office = localizedDraft ?? localizedPublished ?? (legacyExample ? await loadExampleOffice() : sample?.office);
  const previous = published && (localizedPublished ?? localizedDraft);
  const showIntroduction = !project || !published || allowedDraft;
  const room = <OfficeRoom key={(sample?.id ?? project?.id ?? repo) + (office?.commit ?? "") + (agent ?? "")}
    office={office} agent={agent} harness={harness} project={project}
    example={legacyExample} compact={showExamples && !agent} seats={published?.seats} published={Boolean(published && !draft)}
    publicExample={sample && { id: sample.id, author: sample.author, github: sample.github, description: sample.description }} />;
  return <main className="agents-page" id="main-content">
    {showIntroduction && <OfficeEntrance repo={allowedDraft ? repo : ""} error={error}
      visit={showExamples ? "#buscar-equipes" : !office ? exampleOfficeHref : undefined}
      visitLabel={showExamples ? "Explorar escritórios" : "Conhecer sala de exemplo"}
      project={project?.mine ? project.id : undefined}>{room}</OfficeEntrance>}
    <div className="shell office-page-body">
    {!showIntroduction && <header className="office-entrance-project"><div><h1>{project?.name}</h1><p>{project?.description}</p></div>
        {project && (project.mine || !preview) && <Link className="btn btn-light office-refresh" href={"/agentes?" + new URLSearchParams({
          projeto: project.id, repositorio: published.tracking, ...(published.harness ? { harness: published.harness } : {}),
        })} prefetch={false}>Conferir atualização no GitHub</Link>}
      </header>}
    {project && <p className="office-context"><Link href={"/projetos/" + project.id}>{project.name}</Link>
      {project.authorId && <> · <Link href={"/pessoas#perfil/" + project.authorId}>{project.author}</Link></>}</p>}
    {!!localizedDraft?.agents.length && <OfficePublish key={localizedDraft.commit + repo} draft={localizedDraft} tracking={repo}
      project={project?.id} previous={published && previous ? { revision: published.revision, office: previous } : undefined} harness={harness} />}
    {!showIntroduction && room}
    {showExamples && <OfficeDirectory rooms={roomDirectory} selectedExample={sample?.id} />}
    </div>
  </main>;
}
