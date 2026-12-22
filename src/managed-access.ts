// Only the in-process Habitat adapter can mark a request. Client headers
// must never change the standalone Vercel handler's authorization decision.
const editors = new WeakSet<Request>();

export function markManagedEditor(request: Request) {
  editors.add(request);
}

export function isManagedEditor(request: Request) {
  return editors.has(request);
}
