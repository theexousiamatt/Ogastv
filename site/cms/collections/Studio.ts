import { APIError, type CollectionConfig } from 'payload';
import { canReview, canPublish, editorial } from '../access';
import { addBroadcastTransitionTimes } from '../../lib/broadcast-timeline';

const canEdit = ({ req }: { req: { user?: unknown } }) => canReview(req.user);
const canDelete = ({ req }: { req: { user?: unknown } }) => canPublish(req.user);

export const Programmes: CollectionConfig = {
  slug: 'programmes',
  admin: { useAsTitle: 'title', group: 'Video & Live' },
  access: { read: () => true, create: canEdit, update: canEdit, delete: canDelete },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'slug', type: 'text', unique: true, required: true },
    { name: 'description', type: 'textarea' },
    { name: 'cover', type: 'upload', relationTo: 'media' },
    { name: 'presenters', type: 'relationship', relationTo: 'staff-users', hasMany: true },
  ],
};

export const Episodes: CollectionConfig = {
  slug: 'episodes',
  admin: { useAsTitle: 'title', group: 'Video & Live' },
  versions: { drafts: true, maxPerDoc: 20 },
  access: {
    read: ({ req }) => canReview(req.user) ? true : { _status: { equals: 'published' } },
    create: canEdit, update: canEdit, delete: canDelete,
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'slug', type: 'text', required: true, unique: true },
    { name: 'programme', type: 'relationship', relationTo: 'programmes', required: true },
    { name: 'description', type: 'textarea' },
    { name: 'youtubeVideoId', type: 'text', required: true,
      validate: (value: unknown) => /^[\w-]{11}$/.test(String(value || '')) || 'Enter an 11-character YouTube video ID.' },
    { name: 'thumbnail', type: 'upload', relationTo: 'media' },
    { name: 'presenters', type: 'relationship', relationTo: 'staff-users', hasMany: true },
    { name: 'releasedAt', type: 'date' },
    { name: 'relatedArticles', type: 'relationship', relationTo: 'articles', hasMany: true },
  ],
};

export const LiveEvents: CollectionConfig = {
  slug: 'live-events',
  admin: { useAsTitle: 'title', group: 'Video & Live' },
  versions: { drafts: true, maxPerDoc: 20 },
  hooks: {
    beforeDelete: [({req,id}) => {
      // Prevent bypassing the newsroom UI to delete a transmitting broadcast.
      // Payload collection access still limits deletion to administrators/EIC.
      return req.payload.findByID({collection:'live-events',id,overrideAccess:true,depth:0,draft:false})
        .then(event=>{
          if(event.broadcastStatus==='live'||event.broadcastStatus==='interrupted')
            throw new Error('End this live broadcast before deleting its event.');
        });
    }],
    beforeChange: [({data,originalDoc,req}) => {
      if(req.user && !canPublish(req.user)){
        const wasActive = ['live','interrupted'].includes(originalDoc?.broadcastStatus) || Boolean(originalDoc?.publisherSessionId);
        const becomesActive = ['live','interrupted'].includes(data.broadcastStatus);
        const affectsBroadcast = ['sourceType','youtubeVideoId','broadcastStatus','actualStart','actualEnd','_status']
          .some(field => Object.hasOwn(data,field) && (data[field] ?? null) !== (originalDoc?.[field] ?? null));
        if((wasActive || becomesActive) && affectsBroadcast)
          throw new APIError('Use Broadcast Studio to change an active broadcast.',403);
      }
      // Applies equally to the End Broadcast button and manual newsroom status edits.
      // Do not fill missing timestamps on unchanged historical ENDED records.
      Object.assign(data,addBroadcastTransitionTimes(data,{
        broadcastStatus:originalDoc?.broadcastStatus,
        actualEnd:originalDoc?.actualEnd,
      },new Date().toISOString()));
      return data;
    }],
  },
  access: {
    read: ({ req }) => canReview(req.user) ? true : { _status: { equals: 'published' } },
    create: ({ req }) => editorial(req.user), update: canEdit, delete: canDelete,
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'slug', type: 'text', unique: true, required: true },
    { name: 'description', type: 'textarea' },
    { name: 'location', type: 'relationship', relationTo: 'locations' },
    { name: 'venue', type: 'text' },
    { name: 'artwork', type: 'upload', relationTo: 'media' },
    { name: 'scheduledStart', type: 'date', required: true },
    { name: 'actualStart', type: 'date' },
    { name: 'actualEnd', type: 'date' },
    {
      name: 'broadcastStatus', type: 'select', defaultValue: 'scheduled', required: true,
      options: [
        { label: 'Scheduled', value: 'scheduled' },
        { label: 'Live', value: 'live' },
        { label: 'Interrupted', value: 'interrupted' },
        { label: 'Ended', value: 'ended' },
        { label: 'Replay Available', value: 'replay_available' },
        { label: 'Cancelled', value: 'cancelled' },
      ],
    },
    { name: 'sourceType', type: 'select', defaultValue: 'cloudflare', options: [{ label: 'Phone camera (Cloudflare)', value: 'cloudflare' }, { label: 'YouTube', value: 'youtube' }] },
    { name: 'publisherSessionId', type: 'text', admin: { hidden: true }, access: { read: ({ req }) => canPublish(req.user), create: () => false, update: () => false } },
    { name: 'broadcasterStaffId', type: 'text', admin: { hidden: true }, access: { read: ({ req }) => canPublish(req.user), create: () => false, update: () => false } },
    { name: 'youtubeVideoId', type: 'text',
      validate: (value: unknown) => !value || /^[\w-]{11}$/.test(String(value)) || 'Enter a valid YouTube video ID.' },
    { name: 'recording', type: 'relationship', relationTo: 'episodes' },
    { name: 'presenters', type: 'relationship', relationTo: 'staff-users', hasMany: true },
    // Stream keys are deliberately not stored here. Use provider-managed credentials/secrets.
  ],
};
