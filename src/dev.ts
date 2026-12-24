import 'dotenv/config';
import { createServer } from 'node:http';
import { DISPATCH_NAME } from './brand.js';
import { serveDispatch } from './http.js';

const port = Number(process.env.PORT ?? 3000);
const server = createServer((req, res) =>
  serveDispatch(req, res, new URL(req.url ?? '/', `http://localhost:${port}`)),
);

server.listen(port, '127.0.0.1', () => {
  console.log(`\n📰 ${DISPATCH_NAME.toUpperCase()} local server listening:`);
  console.log(`   • Cornwall Market                        http://localhost:${port}/`);
  console.log(`   • Raw 800×480 TRMNL display              http://localhost:${port}/dispatch`);
  console.log(`   • Interactive preview                    http://localhost:${port}/dispatch?frame=1`);
  console.log(`   • What's Happening (Public Calendar):    http://localhost:${port}/whats-on`);
  console.log(`   • Newspaper & Newsletter Mockups (10):   http://localhost:${port}/mockups`);
  console.log(`   • Pressroom Admin & Full Data View:      http://localhost:${port}/admin`);
  console.log(`   • Synthesized JSON State:                http://localhost:${port}/api/state`);
  console.log(`   • Cornwall Chronicle PDF Digest:         http://localhost:${port}/api/chronicle\n`);
});
