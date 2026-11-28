import type { Metadata } from 'next';
import { getPayload } from 'payload';
import config from '../../../payload.config';
import { LiveBroadcastStage } from '../../../components/LiveBroadcastStage';
import { YouTubeLiveStage } from '../../../components/YouTubeLiveStage';
import { isYouTubeLiveVideoId } from '../../../lib/youtube-live';
import Link from 'next/link';
import { LiveHubRefresh } from '../../../components/LiveHubRefresh';
import './live.css';

export const metadata:Metadata={title:'Live Broadcasts',description:'Watch OgasTV Nigeria live coverage and events.'};
export const dynamic='force-dynamic';

export default async function LivePage({searchParams}:{searchParams:Promise<{event?:string|string[]}>}){
  const query=await searchParams;
  const cms=await getPayload({config});
  const events=await cms.find({
    collection:'live-events',overrideAccess:true,draft:false,depth:0,pagination:false,sort:'-updatedAt',
    where:{and:[{_status:{equals:'published'}},{broadcastStatus:{equals:'live'}},
      {actualEnd:{exists:false}}]},
  });
  const now=Date.now();
  // Show only event-backed broadcasts. A static environment-video fallback could
  // incorrectly display LIVE after every newsroom event has ended.
  const active=events.docs.filter(event=>{
    if(event.actualEnd)return false;
    if(event.sourceType==='youtube')return isYouTubeLiveVideoId(event.youtubeVideoId);
    if(event.sourceType!=='cloudflare'||!event.publisherSessionId)return false;
    const started=Date.parse(event.actualStart||event.updatedAt||'');
    return Number.isFinite(started)&&started<=now&&now-started<24*60*60*1000;
  });
  const requested=typeof query.event==='string'?query.event:null;
  const live=requested?active.find(event=>String(event.id)===requested):active[0];
  return <div className="ogas-live-page">
    <LiveHubRefresh/>
    <section className="ogas-live-page__heading wrap" aria-labelledby="ogas-live-title">
      <span className="ogas-live-page__eyebrow">
        <span className="ogas-live-page__signal" aria-hidden="true"/>
        OgasTV / On Air
      </span>
      <h1 id="ogas-live-title">Live from the story.</h1>
      <p>Choose a live broadcast and follow stories as they happen across Nigeria.</p>
    </section>
    <section className="ogas-live-page__stage wrap"
      aria-label={live?'Live broadcast player':'Broadcast status'}>
      {live?.sourceType==='youtube'&&isYouTubeLiveVideoId(live.youtubeVideoId)?
        <YouTubeLiveStage key={live.id} eventId={Number(live.id)} videoId={live.youtubeVideoId}
          title={String(live.title||'Live coverage')}
          description={typeof live.description==='string'?live.description:null}/>:
        live?<LiveBroadcastStage key={live.id} eventId={Number(live.id)}
          title={String(live.title||'Live coverage')}
          description={typeof live.description==='string'?live.description:null}/>:
          <div className="live-player ogas-live-page__player">
            <div className="live-placeholder ogas-live-page__offline">
              <span className="ogas-live-page__offline-symbol" aria-hidden="true">◉</span>
              <h2>{requested?'This broadcast is off air.':'Off air for now.'}</h2>
              <p>{active.length?'Choose another live broadcast below.':'Our next broadcast will appear here when we go live.'}</p>
            </div>
          </div>}
    </section>
    {active.length>0&&<section className="wrap ogas-live-hub" aria-labelledby="live-hub-title">
      <div className="ogas-live-hub__heading"><h2 id="live-hub-title">Live broadcasts</h2><span>{active.length} on air</span></div>
      <div className="ogas-live-hub__grid">{active.map(event=><Link key={event.id} href={'/live?event='+event.id} scroll={false} prefetch={false} aria-current={live?.id===event.id?'true':undefined} className="ogas-live-hub__card">
        <div className="ogas-live-hub__cover"><span className="ogas-live-hub__badge">● LIVE</span><span aria-hidden="true" className="ogas-live-hub__play">▶</span></div>
        <div className="ogas-live-hub__copy"><strong>{event.title}</strong><span>{typeof event.venue==='string'&&event.venue?event.venue:'OgasTV Nigeria'} · {event.sourceType==='youtube'?'YouTube':'Field broadcast'}</span><span>{live?.id===event.id?'Now watching':'Watch live →'}</span></div>
      </Link>)}</div>
    </section>}
  </div>;
}
