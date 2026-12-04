import { LoadingRows } from "./loading-rows";

export default function Loading() {
  return <main className="shell route-pending" id="main-content" aria-busy="true">
    <p role="status">Carregando página…</p><LoadingRows />
  </main>;
}
