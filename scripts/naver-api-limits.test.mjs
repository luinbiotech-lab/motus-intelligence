// NAVER API HUB notice (owner pasted 2026-12-24, effective 2027-01-25 16:00 KST): every search API (blog, news, webkr, ...)
// allows display ≤ 20, start ≤ 181, no sort=date, total ≤ 200, 5,000 calls/day and 20/s per Application; larger values
// return an error. This guard fails CI if any source line that calls a HUB search endpoint asks for more.
import test from 'node:test';import assert from 'node:assert/strict';
import {readdirSync,readFileSync,statSync} from 'node:fs';import {join} from 'node:path';
const ROOTS=['src','scripts'],HUB=/naverapihub\.apigw\.ntruss\.com\/search\/v1\//;
const files=dir=>readdirSync(dir).flatMap(name=>{const path=join(dir,name);return statSync(path).isDirectory()?files(path):/\.(m?js|ts)$/.test(name)&&!/\.test\./.test(name)?[path]:[]});
export function violations(line){
 const out=[];const num=key=>{const m=new RegExp(`[?&]${key}=(\\d+)`).exec(line);return m?Number(m[1]):null};
 if((num('display')??0)>20)out.push('display>20');
 if((num('start')??0)>181)out.push('start>181');
 if(/[?&]sort=date\b/.test(line))out.push('sort=date');
 return out;
}
test('limit checker catches each rule',()=>{
 assert.deepEqual(violations('https://naverapihub.apigw.ntruss.com/search/v1/blog?query=x&display=100&start=200&sort=date'),['display>20','start>181','sort=date']);
 assert.deepEqual(violations('https://naverapihub.apigw.ntruss.com/search/v1/blog?query=x&display=20&start=181&sort=sim'),[]);
});
test('every HUB search call in src/ and scripts/ stays within the 2027-01-25 limits',()=>{
 const found=[];
 for(const root of ROOTS)for(const file of files(root))readFileSync(file,'utf8').split('\n').forEach((line,i)=>{if(HUB.test(line)||/\$\{(?:API|BLOG_API)\}\?/.test(line)){const v=violations(line);if(v.length)found.push(`${file}:${i+1} ${v.join(',')}`)}});
 assert.deepEqual(found,[]);
});
