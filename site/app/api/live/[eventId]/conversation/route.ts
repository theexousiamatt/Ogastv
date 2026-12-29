import { getPayload } from 'payload';
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import config from '@/payload.config';

type Context = { params: Promise<{ eventId: string }> };
const json = (data: unknown, status = 200) => NextResponse.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});
const cookie = 'ogas_viewer';
function viewer(req: NextRequest) {
  const value = req.cookies.get(cookie)?.value;
  return value && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value) ? value : null;
}

async function conversation(context: Context) {
  const {eventId} = await context.params;
  if (!/^[1-9]\d{0,9}$/.test(eventId) || Number(eventId) > 2147483647) return null;
  const cms = await getPayload({config});
  const db = cms.db.pool;
  const event = await db.query(
    "SELECT id FROM ogastv.live_events WHERE id=$1 AND _status='published' AND broadcast_status IN ('live','ended','replay_available')",
    [eventId],
  );
  return event.rowCount ? { db, eventId } : null;
}

export async function GET(req: NextRequest, context: Context) {
  const thread = await conversation(context);
  if (!thread) return json({error:'Broadcast unavailable.'}, 404);
  const {db, eventId} = thread;
  const before = req.nextUrl.searchParams.get('before');
  if (before !== null && (!/^[1-9]\d{0,9}$/.test(before) || Number(before)>2147483647)) return json({error:'Invalid page.'},400);
  const [comments, reactions] = await Promise.all([
    db.query('SELECT id,name,body,created_at FROM ogastv.live_comments WHERE event_id=$1 AND ($2::integer IS NULL OR id<$2) ORDER BY id DESC LIMIT 26',[eventId,before]),
    db.query('SELECT kind,count(*)::integer AS total,bool_or(viewer=$2::uuid) AS selected FROM ogastv.live_reactions WHERE event_id=$1 GROUP BY kind',[eventId,viewer(req)]),
  ]);
  return json({ comments:comments.rows.slice(0,25), more:comments.rows.length>25, reactions:reactions.rows });
}

export async function POST(req: NextRequest, context: Context) {
  if (!req.headers.get('content-type')?.startsWith('application/json')) return json({error:'Expected JSON.'},415);
  const data = await req.json().catch(()=>null);
  if (!data || typeof data !== 'object') return json({error:'Invalid request.'},400);
  const thread = await conversation(context);
  if (!thread) return json({error:'Broadcast unavailable.'},404);
  const {db,eventId} = thread;
  const id = viewer(req) || randomUUID();
  if (data.action === 'comment') {
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    const body = typeof data.body === 'string' ? data.body.trim() : '';
    if (!name || name.length>40 || !body || body.length>500) return json({error:'Enter a name and a comment of up to 500 characters.'},400);
    await db.query('INSERT INTO ogastv.live_comments(event_id,name,body) VALUES ($1,$2,$3)',[eventId,name,body]);
  } else if (data.action === 'react' && ['like','love','applause',null].includes(data.kind)) {
    if (data.kind === null) await db.query('DELETE FROM ogastv.live_reactions WHERE event_id=$1 AND viewer=$2',[eventId,id]);
    else await db.query('INSERT INTO ogastv.live_reactions(event_id,viewer,kind) VALUES ($1,$2,$3) ON CONFLICT(event_id,viewer) DO UPDATE SET kind=excluded.kind',[eventId,id,data.kind]);
  } else return json({error:'Unknown action or reaction.'},400);
  const response = json({ok:true});
  response.cookies.set(cookie,id,{httpOnly:true,sameSite:'lax',secure:req.nextUrl.protocol==='https:',path:'/',maxAge:31536000});
  return response;
}
