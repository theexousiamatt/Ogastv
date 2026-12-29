'use client';

import { useEffect, useState } from 'react';
import styles from './BroadcastConversation.module.css';

const choices = {like:'👍 Like',love:'❤️ Love',applause:'👏 Applause'};
type Page = {
  comments: {id:number;name:string;body:string;created_at:string}[];
  reactions: {kind:string;total:number;selected:boolean}[];
  more:boolean;
};

export function BroadcastConversation({eventId}:{eventId:number}) {
  const url = '/api/live/'+eventId+'/conversation';
  const [before,setBefore] = useState<number>();
  const [version,refresh] = useState(0);
  const [page,setPage] = useState<Page>();
  const [loadError,setLoadError] = useState(false);
  const [message,setMessage] = useState('');
  const [name,setName] = useState('');
  const [body,setBody] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const response = await fetch(url+(before?'?before='+before:''),{signal:controller.signal,cache:'no-store'});
        if (!response.ok) throw new Error();
        const data:Page = await response.json();
        if (!controller.signal.aborted) {setPage(data);setLoadError(false);}
      } catch { if (!controller.signal.aborted) setLoadError(true); }
      if (!controller.signal.aborted && !before) timer = setTimeout(read,8000);
    }
    void read();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[url,before,version]);
  async function send(data:object,comment=false) {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
      if (!response.ok) throw new Error();
      if (comment) {setBody('');setBefore(undefined);setMessage('Comment posted.');}
      refresh(v=>v+1);
    } catch {setMessage('Could not save. Please try again.');}
    finally {setBusy(false);}
  }
  function navigate(cursor?:number){setPage(undefined);setBefore(cursor);}
  return <section className={styles.panel} aria-label="Broadcast conversation">
    <h3>Conversation</h3>
    <div className={styles.controls} aria-label="Broadcast reactions" role="group">
      {Object.entries(choices).map(([kind,label])=>{
        const reaction=page?.reactions.find(r=>r.kind===kind);
        return <button key={kind} disabled={!page||busy} aria-pressed={!!reaction?.selected}
          onClick={()=>send({action:'react',kind:reaction?.selected?null:kind})}>{label} {reaction?.total||0}</button>;
      })}
    </div>
    <form onSubmit={e=>{e.preventDefault();void send({action:'comment',name,body},true);}}>
      <input aria-label="Display name" placeholder="Your name" maxLength={40} required value={name} onChange={e=>setName(e.target.value)}/>
      <textarea aria-label="Comment" placeholder="Add a comment…" maxLength={500} required rows={2} value={body} onChange={e=>setBody(e.target.value)}/>
      <button disabled={busy||!name.trim()||!body.trim()}>Post comment</button>
    </form>
    <span role="status">{message}</span>
    {loadError?<p>Couldn’t load comments. <button onClick={()=>refresh(v=>v+1)}>Retry</button></p>:
      !page?<p>Loading comments…</p>:!page.comments.length?<p>Be the first to comment.</p>:null}
    {page?.comments.map(c=><div className={styles.comment} key={c.id}><strong>{c.name}</strong>{' '}
      <time dateTime={c.created_at}>{new Date(c.created_at).toLocaleString('en-NG',{dateStyle:'medium',timeStyle:'short'})}</time>
      <p>{c.body}</p></div>)}
    <div className={styles.controls}>
      {before&&<button onClick={()=>navigate()}>Latest comments</button>}
      {page?.more&&<button onClick={()=>navigate(page.comments[page.comments.length-1].id)}>Older comments</button>}
    </div>
  </section>;
}
