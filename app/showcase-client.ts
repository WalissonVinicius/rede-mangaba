import { authenticatedFetch } from "./supabase-auth";

export async function showcaseAction<T>(data: object): Promise<T> {
  const response = await authenticatedFetch("/api/showcase", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw Error(typeof result.error === "string" ? result.error : "Tente novamente.");
  return result;
}
