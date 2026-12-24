import test from 'node:test';
import assert from 'node:assert/strict';
import { studioOrigin, studioAllowedOrigins, isStudioRequestOriginAllowed } from '../lib/studio-origin.ts';

const allowed = (headers, env = 'production', config = 'http://localhost:3000') =>
  isStudioRequestOriginAllowed(new Headers(headers), env, config);

test('production trusts only apex and www, irrespective of deployment URL', () => {
  assert.equal(studioOrigin('production', 'http://localhost:3000'), 'https://ogastvafrica.ng');
  assert.deepEqual(studioAllowedOrigins('production'), ['https://ogastvafrica.ng', 'https://www.ogastvafrica.ng']);
  for (const origin of studioAllowedOrigins('production')) assert.equal(allowed({origin}), true);
});
test('rejects explicit malicious, insecure, malformed and proxy origins', () => {
  for (const origin of ['https://evil.example', 'https://ogastvafrica.ng.evil.example', 'http://ogastvafrica.ng', 'https://ogastvafrica.ng:444', 'http://localhost:3000', 'https://ogastv-cms.inspirarestudio.com', 'invalid']) {
    assert.equal(allowed({origin, 'sec-fetch-site':'same-origin'}), false);
  }
});
test('accepts a missing or redacted Origin only with browser same-origin metadata', () => {
  for (const headers of [{}, {origin:'null'}]) {
    assert.equal(allowed(headers), false);
    assert.equal(allowed({...headers, 'sec-fetch-site':'same-origin'}), true);
    assert.equal(allowed({...headers, 'sec-fetch-site':'same-site'}), false);
    assert.equal(allowed({...headers, 'sec-fetch-site':'cross-site'}), false);
  }
});
test('forwarded host and referer cannot authorize a request', () => {
  assert.equal(allowed({'x-forwarded-host':'ogastvafrica.ng',host:'ogastvafrica.ng',referer:'https://ogastvafrica.ng/studio'}), false);
  assert.equal(allowed({origin:'https://ogastvafrica.ng','sec-fetch-site':'cross-site'}), false);
});
test('development uses the configured origin, not the production allowlist', () => {
  assert.equal(studioOrigin('development','http://localhost:3001/'), 'http://localhost:3001');
  assert.equal(allowed({origin:'http://localhost:3001'}, 'development','http://localhost:3001'),true);
  assert.equal(allowed({origin:'https://ogastvafrica.ng'}, 'development','http://localhost:3001'),false);
  assert.equal(studioOrigin('production','https://ogastv-cms.inspirarestudio.com'),'https://ogastvafrica.ng');
});
