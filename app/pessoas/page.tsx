import { connection } from "next/server";
import Directory from "../directory";

export const metadata = { title: "Pessoas · Rede Mangaba" };

export default async function PeoplePage() {
  await connection();
  return <main id="main-content"><Directory /></main>;
}
