import { exampleOffice, parseOfficeUrl, type Office } from "./github-office";
import { localizeOffice } from "./office-language";

export const exampleOfficeHref = "/agentes?exemplo=1#escritorio";

export async function loadExampleOffice(): Promise<Office> {
  const source = parseOfficeUrl(exampleOffice);
  const base = `https://github.com/${source.owner}/${source.repo}/blob/${source.ref}/${source.folder}/src/job_posting/`;
  const path = source.folder + "/src/job_posting/config/agents.yaml";
  const agents = ["research_agent", "writer_agent", "review_agent"].map(key => ({
    id: path + ":" + key,
    name: "", role: "", source: base + "config/agents.yaml", registration: base + "crew.py",
  }));
  // Snapshot of the registered agents and sequential task assignments at the pinned revision.
  return localizeOffice({
    source, commit: source.ref, agents, incomplete: false, teams: [],
    steps: [0, 0, 1, 2, 0].map(index => ({ agentId: agents[index].id, description: "", output: "" })),
  });
}
