export function sameOrigin(request: Request) {
  const url = new URL(request.url);
  // No Next, request.url pode usar o host interno mesmo quando Host contém o domínio visitado.
  const host = (request.headers.get("host") ?? url.host).toLowerCase();
  const protocol = request.headers.get("x-forwarded-proto") ?? url.protocol.slice(0, -1);
  return (protocol === "https" || protocol === "http") && request.headers.get("origin") === `${protocol}://${host}`;
}
