import test from 'node:test';
import assert from 'node:assert/strict';
import {feedError,collectKbBrokerResearch} from '../src/operations/market-research-feeds.js';

// Clark M10 12/9: KB research FAILED 12/7-12/9 as a bare FEED_FETCH_FAILED, so the cause could not be told apart.
test('feed errors name a timeout and a system error code, never a message or URL', async()=>{
  assert.equal(feedError(new Error('FEED_HTTP_503')),'FEED_HTTP_503');
  const timeout=new Error('timed out');timeout.name='TimeoutError';assert.equal(feedError(timeout),'FEED_TIMEOUT');
  assert.equal(feedError(Object.assign(new TypeError('fetch failed'),{cause:{code:'ECONNRESET'}})),'FEED_FETCH_FAILED:ECONNRESET');
  assert.equal(feedError(Object.assign(new TypeError('fetch failed'),{cause:{code:'https://x.example/?key=1'}})),'FEED_FETCH_FAILED');
  assert.equal(feedError('x'),'FEED_FETCH_FAILED');
  const r=await collectKbBrokerResearch('2026-12-09T08:00:00Z',(async()=>{throw Object.assign(new TypeError('fetch failed'),{cause:{code:'UND_ERR_CONNECT_TIMEOUT'}})}) as typeof fetch);
  assert.equal(r.audit[0]!.error,'FEED_FETCH_FAILED:UND_ERR_CONNECT_TIMEOUT');
});
