import "./office.css";

export default function AgentsLoading() {
  return <main className="agents-page" aria-busy="true" id="main-content">
    <div className="office-loading-hero">
      <div className="shell office-entrance-content">
        <div className="office-loading-copy" role="status"><h1>Agentes</h1><p>Carregando escritório…</p></div>
        <div className="office-stage office-loading-room" aria-hidden="true"><span className="office-skeleton" /></div>
      </div>
    </div>
  </main>;
}
