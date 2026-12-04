import { redirect } from "next/navigation";

export default async function ProjectPage({ params }: PageProps<"/projetos/[id]">) {
  const { id } = await params;
  redirect("/projetos#projeto/" + encodeURIComponent(id));
}
