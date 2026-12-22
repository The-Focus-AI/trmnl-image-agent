// Move the browser to Gaia rather than proxying a privileged WebSocket or
// sending Vercel cookies to the workbench. Only a configured origin is valid.
export function GET(request: Request): Response {
  return habitatRedirect(request, '/shell/');
}

export function habitatRedirect(request: Request, path: '/shell/' | '/admin'): Response {
  const origin = URL.parse(process.env.CORNWALL_HABITAT_ORIGIN ?? '');
  const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
  if (!origin || origin.protocol !== 'https:' || origin.username || origin.password ||
      origin.host === new URL(request.url).host || origin.href !== origin.origin + '/') {
    return new Response('The newsroom needs a configured Habitat host.', { status: 503, headers });
  }
  return new Response(null, { status: 307, headers: { ...headers, Location: origin.origin + path } });
}
