import test from 'node:test';
import assert from 'node:assert/strict';
import {providerDomain} from '../src/production/verification-artifact.js';

test("Google's channels count as one source; other companies stay separate", () => {
  for(const url of ['https://blog.google/technology/ai/x/','https://deepmind.google/blog/x/','https://cloud.google.com/blog/x','https://research.google/blog/x','https://developers.googleblog.com/x'])
    assert.equal(providerDomain(url),'google',url);
  assert.equal(providerDomain('https://blogs.nvidia.com/x'),'nvidia.com');
  assert.equal(providerDomain('https://www.anthropic.com/news/x'),'anthropic.com');
  assert.equal(providerDomain('https://notgoogle.com/x'),'notgoogle.com');
});
