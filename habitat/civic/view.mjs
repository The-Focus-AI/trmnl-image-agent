import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './build.mjs';
import { createCivicTools } from './tools.mjs';
import { hash, isDigest } from '../warehouse/provenance.mjs';

// Serve a verified snapshot and cited originals only, never a directory tree.
export function openArchive(dir = root, { managed = false } = {}) {
  let version, data, browser, originals, tools;
  async function refresh() {
    const name = join(dir,'verified.json');
    const {ino} = await stat(name);
    if (version === ino) return;
    const {summary,listing,links,docket,reported,schedules,motions} = JSON.parse(await readFile(name,'utf8'));
    const urls = new Map(listing.map(d=>[d.url,d]));
    const dates = new Map();
    for (const link of links) {
      if (link.superseded || !link.date || !link.sha256 || link.kind!=='minutes') continue;
      if (!dates.has(link.sha256)) dates.set(link.sha256,new Set());
      dates.get(link.sha256).add(link.date);
    }
    const cases = docket.map(a=>({...a,doc:urls.get(a.url)?.sha256}));
    const all = listing.map(({pages, ...d}) => ({...d,dates:[...(dates.get(d.sha256)||[])].sort(),
      pageCount:pages.length, sample:pages[0].replace(/\s+/g,' ').trim().slice(0,175)}));
    const gaps = links.filter(l=>!l.sha256);
    const output = JSON.stringify({summary,docs:all,cases,reported,schedules,gaps,
      motions,versions:links.filter(l=>l.superseded && l.sha256)});
    const text = listing.map(d=>[d.sha256,d.pages.map(p=>p.replace(/\s+/g,' '))]);
    if (!managed) {
      tools = createCivicTools({listing,links,docket,reported,schedules,motions});
      originals = new Map(listing.map(d=>[d.sha256,d]));
    }
    data = text;
    browser = output;
    version = ino;
  }
  async function handle(req, res, path = req.url) {
    const send = (type, body, status=200) => {
      res.writeHead(status,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store',
        'Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer',
        'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"});
      res.end(body);
    };
    if (!['GET','HEAD'].includes(req.method)) return send('text/plain','Read only',405);
    if (managed) {
      if (req.headers['x-gaia-surface'] !== 'shell' ||
          !['admin','editor','viewer','token'].includes(req.headers['x-gaia-agent-access']))
        return send('text/plain','Sign in to the Cornwall Habitat',403);
    } else if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(req.headers.host||'')) {
      return send('text/plain','Local reader only',403);
    }
    try {
      const {pathname,searchParams} = new URL(path,'http://localhost');
      if (pathname==='/') return send('text/html; charset=utf-8',await readFile(join(import.meta.dirname,'index.html')));
      if (pathname==='/reader.js') return send('text/javascript; charset=utf-8',await readFile(join(import.meta.dirname,'reader.js')));
      if (managed && !['/data','/search'].includes(pathname)) return send('text/plain','Unknown record',404);
      await refresh();
      if (pathname==='/data') return send('application/json',browser);
      if (pathname==='/search') {
        const term = (searchParams.get('q')??'').trim().toLowerCase().slice(0,140);
        const matches = {};
        if(term) for(const [id,pages] of data) {
          for(const [i,page] of pages.entries()){
            const at = page.toLowerCase().indexOf(term);
            if(at<0) continue;
            matches[id]={page:i+1,text:page.slice(Math.max(0,at-92),at+term.length+108)};
            break;
          }
        }
        return send('application/json',JSON.stringify(matches));
      }
      const id = pathname.split('/').at(-1);
      if (isDigest(id) && originals.has(id)) {
        const row = originals.get(id);
        if (pathname==='/text/'+id) return send('text/plain; charset=utf-8',row.pages.map(
          (text,i)=>row.format==='pdf' ? 'Page '+(i+1)+'\n\n'+text : text).join('\n\n'));
        if (pathname==='/original/'+id) {
          const bytes = await readFile(join(dir,'lake/original',id));
          if(hash(bytes)!==id) throw Error('Mismatched original');
          if(row.format==='pdf') return send('application/pdf',bytes);
          res.setHeader('Content-Disposition','attachment; filename="cornwall-'+id.slice(0,10)+'.'+row.format+'"');
          return send('application/octet-stream',bytes);
        }
      }
      send('text/plain','Unknown record',404);
    } catch {
      send('text/plain','Could not read the verified archive.',503);
    }
  }
  if (managed) return { handle };
  return {handle, async invoke(name, args) {
    await refresh();
    if (!Object.hasOwn(tools,name)) throw Error('Unknown civic tool');
    return tools[name](args);
  }};
}

// The Hub protects /api/ and injects the caller's role. Its relay follows
// HTTP redirects internally, so send browsers to that path explicitly.
export function managedRecords(dir) {
  const archive = openArchive(dir, { managed: true });
  const prefix = '/api/dispatch/town-records';
  return async (req, res) => {
    const { pathname, search } = new URL(req.url, 'http://localhost');
    if (['/town-records', '/town-records/', prefix].includes(pathname)) {
      res.setHeader('Cache-Control', 'no-store');
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return true;
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        'Referrer-Policy': 'no-referrer',
      }).end(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Town records</title>
        <meta http-equiv="refresh" content="0;url=${prefix}/"><a href="${prefix}/">Open town records</a></html>`);
      return true;
    }
    if (pathname.startsWith('/town-records/')) {
      res.writeHead(404, { 'Cache-Control': 'no-store' }).end();
      return true;
    }
    if (!pathname.startsWith(prefix + '/')) return false;
    await archive.handle(req, res, pathname.slice(prefix.length) + search);
    return true;
  };
}

export function explorer(dir = root) {
  return createServer(openArchive(dir).handle);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const port = Number(process.argv[2] || 7464);
  explorer().listen(port,'127.0.0.1',()=>console.log('Civic archive at http://127.0.0.1:'+port));
}
