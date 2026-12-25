import { randomUUID } from 'node:crypto';
import { getPayload } from 'payload';
import { NextRequest, NextResponse } from 'next/server';
import config from '../../../../payload.config';
import { editorial, getStaff } from '../../../../cms/access';
import { parseYouTubeLiveId, isYouTubeLiveVideoId } from '../../../../lib/youtube-live';
import { withBroadcastLock } from '../../../../lib/broadcast-lock';
import { youtubeBroadcastHealth } from '../../../../lib/broadcast-health';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
function validOrigin(req:NextRequest){
  const origin=req.headers.get('origin');
  if(!origin)return false;
  try{
    const url=new URL(origin);
    const isPublicOrigin=url.protocol==='https:'&&url.port==='' &&
      ['ogastvafrica.ng','www.ogastvafrica.ng'].includes(url.hostname) &&
      url.origin===origin;
    if(isPublicOrigin)return true;
    // Standalone CI builds can run with a non-production NODE_ENV while
    // still serving the production build. Reject arbitrary cross-origin posts.
    return process.env.NODE_ENV!=='production' && url.origin===req.nextUrl.origin;
  }catch{return false}
}
/** YouTube is an existing third-party livestream embedded here.
 * This endpoint never starts, stops, or takes over a stream on YouTube itself.
 */
export async function POST(req:NextRequest){
  if(!validOrigin(req))return reply({error:'Origin not allowed'},403);
  let body:Record<string,unknown>;
  try{body=await req.json()}catch{return reply({error:'Invalid request'},400)}
  if(!body||typeof body!=='object')return reply({error:'Invalid request'},400);
  try{
    const cms=await getPayload({config});
    const auth=await cms.auth({headers:req.headers});
    const actor=getStaff(auth.user);
    if(!actor||!editorial(actor))return reply({error:'Authorized newsroom login required'},403);

    if(body.action==='start'||body.action==='publish-existing'){
      const id=body.action==='start'?parseYouTubeLiveId(body.youtubeUrl):null;
      let title='';
      let sourceId=id;
      let existingId:number|null=null;
      if(body.action==='start'){
        title=typeof body.title==='string'?body.title.trim():'';
        if(title.length<3||title.length>120)return reply({error:'Enter a broadcast title (3–120 characters).'},400);
        if(!id)return reply({error:'Paste a valid YouTube livestream URL or 11-character video ID.'},400);
      }else{
        existingId=Number(body.eventId);
        if(!Number.isSafeInteger(existingId)||existingId<1)return reply({error:'Invalid broadcast'},400);
        const event=await cms.findByID({collection:'live-events',id:existingId,overrideAccess:true,depth:0,draft:false}).catch(()=>null);
        if(!event||event.sourceType!=='youtube')return reply({error:'YouTube event not found'},404);
        if(event.broadcasterStaffId&&String(event.broadcasterStaffId)!==String(actor.id))return reply({error:'Broadcast ownership required'},403);
        if(event.broadcastStatus!=='scheduled')return reply({error:'Only scheduled YouTube events can be published.'},409);
        sourceId=typeof event.youtubeVideoId==='string'?event.youtubeVideoId:null;
        if(!isYouTubeLiveVideoId(sourceId))return reply({error:'Attach a valid YouTube video ID to this event first.'},400);
        title=String(event.title||'');
      }
      // Verify the source BEFORE publishing. A URL alone does not mean a live stream.
      const verified=await youtubeBroadcastHealth(sourceId!);
      if(verified.status==='unknown'){
        const configuration=verified.reason==='youtube_api_key_missing';
        return reply({error:configuration
          ?'YouTube verification is not configured. Ask an administrator to add YOUTUBE_API_KEY.'
          :'Could not verify this YouTube livestream ('+verified.reason+'). Try again.'},configuration?503:502);
      }
      if(verified.status!=='live'){
        return reply({error:verified.status==='ended'
          ?'This YouTube stream has already ended. It belongs in the archive, not the live player.'
          :'This YouTube stream is not live yet. Start it in YouTube Studio before publishing.'},409);
      }
      const keys=['youtube:'+sourceId,...(existingId?['event:'+existingId]:[])];
      return await withBroadcastLock(cms,keys,async transaction=>{
        if(existingId){
          const latest=await cms.findByID({collection:'live-events',id:existingId,overrideAccess:true,
            depth:0,draft:false,disableErrors:true,req:transaction});
          if(!latest||latest.sourceType!=='youtube')return reply({error:'YouTube event not found'},404);
          if(latest.broadcasterStaffId&&String(latest.broadcasterStaffId)!==String(actor.id))return reply({error:'Broadcast ownership required'},403);
          if(latest.broadcastStatus!=='scheduled'||latest.youtubeVideoId!==sourceId)
            return reply({error:'The scheduled YouTube event changed. Reload it and try again.'},409);
        }
        const duplicates=await cms.find({collection:'live-events',overrideAccess:true,draft:false,depth:0,limit:1,req:transaction,where:{and:[{sourceType:{equals:'youtube'}},{youtubeVideoId:{equals:sourceId!}},{broadcastStatus:{in:['live','interrupted']}},{actualEnd:{exists:false}},...(existingId?[{id:{not_equals:existingId}}]:[])]}});
        if(duplicates.docs.length)return reply({error:'This YouTube video is already on air on OgasTV.'},409);
        const now=new Date().toISOString();
        if(existingId){
          await cms.update({collection:'live-events',id:existingId,overrideAccess:true,draft:false,req:transaction,data:{
            broadcastStatus:'live',_status:'published',sourceType:'youtube',actualStart:now,actualEnd:null,
            broadcasterStaffId:String(actor.id)
          }});
          return reply({ok:true,eventId:existingId,youtubeVideoId:sourceId});
        }
        const description=typeof body.description==='string'?body.description.trim().slice(0,500):'';
        const event=await cms.create({collection:'live-events',overrideAccess:true,draft:false,req:transaction,data:{
          title,slug:'youtube-live-'+randomUUID(),description,
          sourceType:'youtube',youtubeVideoId:sourceId!,scheduledStart:now,actualStart:now,
          actualEnd:null,broadcastStatus:'live',_status:'published',broadcasterStaffId:String(actor.id),
        }});
        return reply({ok:true,eventId:event.id,youtubeVideoId:sourceId},201);
      });
    }

    if(body.action==='end'){
      const id=Number(body.eventId);
      if(!Number.isSafeInteger(id)||id<1)return reply({error:'Invalid broadcast'},400);
      return await withBroadcastLock(cms,'event:'+id,async transaction=>{
        const event=await cms.findByID({collection:'live-events',id,overrideAccess:true,depth:0,draft:false,disableErrors:true,req:transaction});
        if(!event||event.sourceType!=='youtube')return reply({error:'YouTube event not found'},404);
        const isChief=['administrator','editor_in_chief'].includes(String(actor.role||''));
        const isOwner=String(event.broadcasterStaffId||'')===String(actor.id);
        if(!isChief&&!isOwner)return reply({error:'Only the original broadcaster or newsroom lead can end this event.'},403);
        if(event.broadcastStatus==='ended')return reply({ok:true,actualEnd:event.actualEnd||null});
        if(!['live','interrupted'].includes(event.broadcastStatus))return reply({error:'This event is not currently live.'},409);
        const actualEnd=new Date().toISOString();
        await cms.update({collection:'live-events',id,overrideAccess:true,draft:false,req:transaction,data:{
          broadcastStatus:'ended',actualEnd,publisherSessionId:'',broadcasterStaffId:''
        }});
        return reply({ok:true,actualEnd});
      });
    }
    return reply({error:'Invalid action'},400);
  }catch(error){
    console.error('[OgasTV YouTube Live]',error instanceof Error?error.message:'Unknown error');
    return reply({error:'Could not update the OgasTV broadcast. Try again.'},503);
  }
}
