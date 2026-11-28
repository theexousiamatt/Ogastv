import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

const origin = process.env.OGASTV_TEST_ORIGIN || 'http://localhost:3000';
if (process.env.CI !== 'true' || new URL(origin).hostname !== 'localhost' ||
    !process.env.DATABASE_URL?.includes('@localhost:5432/ogastv_ci')) {
  throw new Error('Run the broadcast smoke test only with the isolated CI database');
}
const headers = {'Content-Type':'application/json',Origin:'https://ogastvafrica.ng'};
const password = 'local-test-password-very-long-2026';
async function post(path, data, token) {
  const response = await fetch(origin + path, {
    method:'POST', headers:token ? {...headers,Authorization:'JWT ' + token} : headers,
    body:JSON.stringify(data),
  });
  return {status:response.status, data:await response.json()};
}
async function login(email) {
  const result = await post('/api/staff-users/login', {email,password});
  assert.equal(result.status, 200, 'Disposable staff login failed');
  assert.equal(typeof result.data.token, 'string');
  return result.data.token;
}
async function expectStatus(result, status) {
  const reply = await result;
  assert.equal(reply.status, status, reply.data?.error ?? reply.data?.errors?.[0]?.message);
  return reply.data;
}
const admin = await login('ops@inspirarestudio.com');
const [reporterA, reporterB] = await Promise.all(['a','b'].map(async letter => {
  const email = 'broadcast-qa-' + letter + '@example.invalid';
  await expectStatus(post('/api/staff-users', {email,password,name:'QA Reporter ' + letter,
    role:letter==='a'?'journalist':'editor'}, admin), 201);
  execFileSync('psql', ['-h','localhost','-U','postgres','-d','ogastv_ci','-v','ON_ERROR_STOP=1',
    '-c',"UPDATE ogastv.staff_users SET _verified=true WHERE email='" + email + "'"],
    {env:{...process.env,PGPASSWORD:'temporary-ci-db-password'},stdio:'ignore'});
  return login(email);
}));

const cloudflare = (data, actor) => post('/api/ogas-live', data, actor);
const youtube = (data, actor) => post('/api/ogas-live/youtube', data, actor);
const publicStatus = async eventId => {
  const response = await fetch(origin + '/api/ogas-live/status?eventId=' + eventId);
  assert.equal(response.status, 200);
  return response.json();
};
const hub = async (eventId) => {
  const response = await fetch(origin + '/live' + (eventId ? '?event=' + eventId : ''));
  assert.equal(response.status, 200);
  return response.text();
};

const [first, second] = await Promise.all(['A','B'].map((title,index) =>
  expectStatus(cloudflare({action:'quick-create',title:'QA Camera ' + title}, [reporterA,reporterB][index]), 200)));
assert.notEqual(first.eventId, second.eventId);
await expectStatus(cloudflare({action:'start',eventId:first.eventId}, reporterB), 403);
const [sessionA, sessionB] = await Promise.all([first,second].map(({eventId},index) =>
  expectStatus(cloudflare({action:'start',eventId}, [reporterA,reporterB][index]), 200)));
assert.notEqual(sessionA.sessionId, sessionB.sessionId);
await expectStatus(cloudflare({action:'start',eventId:first.eventId}, reporterA), 409);
const a = {...first,...sessionA};
const b = {...second,...sessionB};
const offer = {sessionDescription:{type:'offer',sdp:'ci-offer'},
  tracks:[{trackName:'camera',mid:'0'},{trackName:'microphone',mid:'1'}]};
await expectStatus(cloudflare({action:'publish',...a,...offer}, reporterB), 403);
await Promise.all([[a,reporterA],[b,reporterB]].map(async ([event,actor]) => {
  await expectStatus(cloudflare({action:'publish',...event,...offer}, actor), 200);
  await expectStatus(cloudflare({action:'go-live',...event}, actor), 200);
}));
await expectStatus(cloudflare({action:'start',eventId:a.eventId}, reporterB), 409);
await expectStatus(cloudflare({action:'stop',...a}, reporterB), 403);
const viewerOffers = await Promise.all([a,b].map(({eventId}) => expectStatus(cloudflare({action:'watch',eventId}), 200)));
assert.notEqual(viewerOffers[0].sessionDescription.sdp, viewerOffers[1].sessionDescription.sdp);

const youtubeRequest = {action:'start',title:'QA YouTube A',youtubeUrl:'https://youtube.com/live/AbC012_xY-z'};
await expectStatus(youtube(youtubeRequest), 403);
await expectStatus(youtube({...youtubeRequest,youtubeUrl:'https://example.invalid/live/AbC012_xY-z'}, reporterA), 400);
const attempts = await Promise.all([reporterA,reporterB].map(actor => youtube(youtubeRequest,actor)));
assert.deepEqual(attempts.map(result => result.status).sort(), [201,409], 'Exactly one concurrent publication of the same YouTube source must succeed');
const winner = attempts.findIndex(result => result.status===201);
const ytA = attempts[winner].data;
const ytB = await expectStatus(youtube({...youtubeRequest,title:'QA YouTube B',youtubeUrl:'BcD123_yZ-a'}, reporterB), 201);
await expectStatus(youtube({action:'end',eventId:ytA.eventId}, [reporterB,reporterA][winner]), 403);
await expectStatus(cloudflare({action:'stop',eventId:ytA.eventId}, admin), 409);
for (const event of [a,b,ytA,ytB]) {
  assert.equal((await publicStatus(event.eventId)).state,'live');
  const markup = await hub(event.eventId);
  assert.match(markup,new RegExp('aria-current="true"[^>]*href="/live\\?event=' + event.eventId + '"|href="/live\\?event=' + event.eventId + '"[^>]*aria-current="true"'));
}
const bothCameras = await hub();
assert.ok(/4 on air/.test(bothCameras.replaceAll('<!-- -->','')), 'The hub must list all four on-air events');

await expectStatus(cloudflare({action:'stop',...a}, reporterA),200);
assert.equal((await publicStatus(a.eventId)).state,'ended');
assert.match(await hub(a.eventId),/This broadcast is off air/);
assert.equal((await publicStatus(b.eventId)).state,'live');
await expectStatus(cloudflare({action:'watch',eventId:b.eventId}),200);
await expectStatus(cloudflare({action:'watch',eventId:a.eventId}),404);

await Promise.all([
  expectStatus(cloudflare({action:'stop',...b}, reporterB),200),
  expectStatus(youtube({action:'end',eventId:ytA.eventId}, [reporterA,reporterB][winner]),200),
  expectStatus(youtube({action:'end',eventId:ytB.eventId}, reporterB),200),
]);
assert.match(await hub(),/Off air for now/);
console.log('Concurrent broadcast smoke passed: independent staff, mocked providers, discovery, direct URLs, duplicate source, and independent termination.');
