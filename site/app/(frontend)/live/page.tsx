import type { Metadata } from 'next';
import { getPayload } from 'payload';
import config from '../../../payload.config';
import { LiveBroadcastStage } from '../../../components/LiveBroadcastStage';
import { YouTubeLiveStage } from '../../../components/YouTubeLiveStage';
import { isYouTubeLiveVideoId } from '../../../lib/youtube-live';
import Link from 'next/link';
import { CirclePlay, MonitorPlay, Radio } from 'lucide-react';
import { LiveHubRefresh } from '../../../components/LiveHubRefresh';
import './live.css';

export const metadata:Metadata={title:'Live Broadcasts',description:'Watch OgasTV Nigeria live coverage and events.'};
export const dynamic='force-dynamic';

export default async function LivePage({searchParams}:{searchParams:Promise<{event?:string|string[]}>}){
  const query=await searchParams;
  const cms=await getPayload({config});
  const events=await cms.find({
    collection:'live-events',overrideAccess:true,draft:false,depth:0,pagination:false,sort:['actualStart','id'],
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
  // Keep the default feed stable when a new event goes live during a refresh.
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
    <div className={`wrap ogas-live-page__layout${active.length?' ogas-live-page__layout--on-air':''}`}>
      {active.length>0&&<section className="ogas-live-hub" aria-labelledby="live-hub-title">
        <div className="ogas-live-hub__heading">
          <h2 id="live-hub-title">Live broadcasts</h2>
          <span><Radio size={14} aria-hidden="true"/> {active.length} on air</span>
        </div>
        <ul className="ogas-live-hub__list">
          {active.map(event=>{
            const selected=live?.id===event.id;
            const source=event.sourceType==='youtube'?'YouTube':'Field broadcast';
            return <li key={event.id}>
              <Link href={'/live?event='+event.id} scroll={false} prefetch={false}
                aria-current={selected?'true':undefined} className="ogas-live-hub__card"
                aria-label={`${event.title}${event.venue?`, ${event.venue}`:''}, ${source}, ${selected?'now watching':'watch live'}`}>
                <span className="ogas-live-hub__icon" aria-hidden="true">
                  {selected?<MonitorPlay size={19}/>:<CirclePlay size={21}/>}
                </span>
                <span className="ogas-live-hub__copy">
                  <strong>{event.title}</strong>
                  <span>{event.venue||source}</span>
                </span>
                {selected&&<span className="ogas-live-hub__selected">Watching</span>}
              </Link>
            </li>;
          })}
        </ul>
      </section>}
      <section className="ogas-live-page__stage" aria-label={live?'Live broadcast player':'Broadcast status'}>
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
                <p>{active.length?'Choose another live broadcast.':'Our next broadcast will appear here when we go live.'}</p>
              </div>
            </div>}
      </section>
    </div>
  </div>;
}
