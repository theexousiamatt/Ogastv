'use client';

import { useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import { liveBroadcastHref } from '../lib/live-broadcast-link';

export function CopyBroadcastLink({ eventId, className }: { eventId: number; className: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    const url = new URL(liveBroadcastHref(eventId), window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
      window.prompt('Copy the broadcast link', url);
    }
  }

  return <button type="button" className={className} onClick={()=>void copy()}>
    {copied?<Check size={16} aria-hidden="true"/>:<Link2 size={16} aria-hidden="true"/>}
    <span aria-live="polite">{copied?'Link copied':'Copy broadcast link'}</span>
  </button>;
}
