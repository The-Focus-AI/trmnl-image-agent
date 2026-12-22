import 'dotenv/config';
import { currentDisplay } from '../src/display.js';

export async function GET(request: Request): Promise<Response> {
  const display = await currentDisplay(request);
  if (display instanceof Response) return display;
  const { edition, headers } = display;
  return Response.json(edition, { headers });
}
