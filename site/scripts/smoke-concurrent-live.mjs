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
const reporters = await Promise.all(['a','b','c','d'].map(async letter => {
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

const [reporterA, reporterB] = reporters;
const cameras = await Promise.all(reporters.map(async (actor,index) => {
  const title = 'QA Camera ' + String.fromCharCode(65+index);
  const {eventId} = await expectStatus(cloudflare({action:'quick-create',title}, actor), 200);
  return {eventId,title,actor};
}));
const [a] = cameras;
assert.equal(new Set(cameras.map(camera=>camera.eventId)).size,4);
await expectStatus(cloudflare({action:'start',eventId:a.eventId}, reporterB),403);
await Promise.all(cameras.map(async camera=>{
  const {sessionId} = await expectStatus(cloudflare({action:'start',eventId:camera.eventId}, camera.actor),200);
  camera.sessionId=sessionId;
}));
assert.equal(new Set(cameras.map(camera=>camera.sessionId)).size,4);
await expectStatus(cloudflare({action:'start',eventId:a.eventId}, reporterA),409);
const offer = {sessionDescription:{type:'offer',sdp:'ci-offer'},
  tracks:[{trackName:'camera',mid:'0'},{trackName:'microphone',mid:'1'}]};
await expectStatus(cloudflare({action:'publish',eventId:a.eventId,sessionId:a.sessionId,...offer}, reporterB),403);
await Promise.all(cameras.map(async ({eventId,sessionId,actor}) => {
  await expectStatus(cloudflare({action:'publish',eventId,sessionId,...offer},actor),200);
  await expectStatus(cloudflare({action:'go-live',eventId,sessionId},actor),200);
}));
await expectStatus(cloudflare({action:'start',eventId:a.eventId},reporterB),409);
await expectStatus(cloudflare({action:'stop',eventId:a.eventId,sessionId:a.sessionId},reporterB),403);
const viewerOffers = await Promise.all(cameras.map(({eventId}) => expectStatus(cloudflare({action:'watch',eventId}),200)));
assert.equal(new Set(viewerOffers.map(viewer=>viewer.sessionDescription.sdp)).size,4);
const selectedCard = /aria-current="true"[^>]*href="\/live\?event=(\d+)"/;
const fourCameraHub = (await hub()).replaceAll('<!-- -->','');
assert.ok(/4 on air/.test(fourCameraHub),'All four cameras appear simultaneously');
assert.equal((fourCameraHub.match(/class="ogas-live-hub__badge"/g)||[]).length,4,
  'Each camera card has a visible Live badge');
assert.equal((fourCameraHub.match(/class="ogas-live-hub__selected"/g)||[]).length,1,
  'Only the active card is marked Watching');
const initialSelection = fourCameraHub.match(selectedCard)?.[1];
assert.ok(cameras.some(camera=>String(camera.eventId)===initialSelection));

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
for (const event of [...cameras,ytA,ytB]) {
  assert.equal((await publicStatus(event.eventId)).state,'live');
  const broadcastPage = await hub(event.eventId);
  assert.match(broadcastPage,/>Copy broadcast link<\/span>/);
  assert.equal(broadcastPage.match(selectedCard)?.[1],String(event.eventId),
    'The shareable link selects its own feed');
}
const mixedHub = (await hub()).replaceAll('<!-- -->','');
assert.ok(/6 on air/.test(mixedHub),'The hub lists four cameras and two YouTube sources');
assert.ok(mixedHub.includes('https://i.ytimg.com/vi/AbC012_xY-z/hqdefault.jpg'),
  'YouTube cards use the video thumbnail');
assert.equal(mixedHub.match(selectedCard)?.[1],initialSelection,
  'New publishers do not switch a viewer away from the default feed');

await expectStatus(cloudflare({action:'stop',eventId:a.eventId,sessionId:a.sessionId}, reporterA),200);
assert.equal((await publicStatus(a.eventId)).state,'ended');
assert.match(await hub(a.eventId),/This broadcast is off air/);
await expectStatus(cloudflare({action:'watch',eventId:a.eventId}),404);
await Promise.all(cameras.slice(1).map(async ({eventId})=>{
  assert.equal((await publicStatus(eventId)).state,'live');
  await expectStatus(cloudflare({action:'watch',eventId}),200);
}));
assert.ok(/5 on air/.test((await hub()).replaceAll('<!-- -->','')));

await Promise.all([
  ...cameras.slice(1).map(({eventId,sessionId,actor})=>
    expectStatus(cloudflare({action:'stop',eventId,sessionId},actor),200)),
  expectStatus(youtube({action:'end',eventId:ytA.eventId}, [reporterA,reporterB][winner]),200),
  expectStatus(youtube({action:'end',eventId:ytB.eventId}, reporterB),200),
]);
assert.match(await hub(),/Off air for now/);
console.log('Concurrent broadcast smoke passed: four independent cameras, mixed providers, stable selection, direct URLs, and independent termination.');
