import ProjectsGallery from "../projects-ui";

export const metadata = { title: "Projetos · Rede Mangaba" };

export default async function ProjectsPage({ searchParams }: PageProps<"/projetos">) {
  const { autor, cadastrar } = await searchParams;
  return <main id="main-content"><ProjectsGallery openEditor={cadastrar === "1"} authorId={typeof autor === "string" ? autor : undefined} /></main>;
}
