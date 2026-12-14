import FaceVote from "./face-vote";

export const metadata = { title: "Rosto da Mangaba · Rede Mangaba" };

export default async function FacePage({ searchParams }: PageProps<"/rosto">) {
  const { fase } = await searchParams;
  return <main id="main-content" className="face-main">
    <FaceVote simulate={fase === "aberta" || fase === "encerrada" ? fase : undefined} />
  </main>;
}
