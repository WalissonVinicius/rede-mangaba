export function LoadingRows() {
  return <div className="skeleton-results" aria-hidden="true">{[0, 1, 2].map(row =>
    <span key={row} className="skeleton-fill" />
  )}</div>;
}
