// Loaded only by the disposable integration server. No production code or
// settings are changed, and all unrecognized provider requests fail closed.
if (process.env.CI !== 'true' ||
    !process.env.DATABASE_URL?.includes('@localhost:5432/ogastv_ci') ||
    process.env.YOUTUBE_API_KEY !== 'ci-mock-only' ||
    process.env.CLOUDFLARE_REALTIME_APP_ID !== 'ci-mock-only' ||
    process.env.CLOUDFLARE_REALTIME_API_TOKEN !== 'ci-mock-only') {
  throw new Error('Run broadcast provider fixtures only with the isolated CI database');
}

const realFetch = globalThis.fetch;
const sessions = new Map();
const activeVideos = new Set(['AbC012_xY-z', 'BcD123_yZ-a']);
let nextSession = 0;

globalThis.fetch = async (input, options) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.hostname === 'www.googleapis.com' && url.pathname === '/youtube/v3/videos') {
    const live = activeVideos.has(url.searchParams.get('id'));
    return Response.json({items: live ? [{
      snippet: {liveBroadcastContent:'live'},
      liveStreamingDetails: {actualStartTime:new Date().toISOString()},
    }] : []});
  }
  if (url.hostname !== 'rtc.live.cloudflare.com') return realFetch(input, options);
  const path = url.pathname.replace(/^\/v1\/apps\/ci-mock-only\/sessions\//, '');
  if (path === 'new' && options.method === 'POST') {
    const sessionId = 'qa-session-' + (++nextSession);
    sessions.set(sessionId, []);
    return Response.json({sessionId});
  }
  const [sessionId, resource] = path.split(/\/(.*)/);
  if (!sessions.has(sessionId)) return Response.json({}, {status:404});
  if (resource === 'tracks/new' && options.method === 'POST') {
    const {tracks} = JSON.parse(options.body);
    if (tracks.every(track => track.location === 'local')) {
      sessions.set(sessionId, tracks.map(track => ({...track,status:'active'})));
      return Response.json({sessionDescription:{type:'answer',sdp:'ci-publisher-answer'}});
    }
    const exists = tracks.every(track => sessions.get(track.sessionId)?.some(
      source => source.trackName === track.trackName));
    if (exists) return Response.json({sessionDescription:{type:'offer',sdp:'ci-viewer-offer-' + tracks[0].sessionId}});
  }
  if (resource === 'renegotiate' && options.method === 'PUT') return Response.json({});
  if (!resource && (!options.method || options.method === 'GET')) {
    return Response.json({tracks:sessions.get(sessionId)});
  }
  return Response.json({errorCode:'unrecognized_test_request'}, {status:400});
};
