import test from 'node:test';
import assert from 'node:assert/strict';
import {collectCalendar,weekWindow,FF_THIS_WEEK,FF_NEXT_WEEK,type WeeklyAudit} from '../src/operations/weekly-review.js';

// Saturday 12/12 run: the this-week feed is still on 12/7~12/11, the next-week feed already lists 12/14~12/18.
const window=weekWindow('2026-12-12');
const thisWeek=[{title:'CPI m/m',country:'USD',date:'2026-12-10T08:30:00-05:00',impact:'High',forecast:'0.3%',previous:'0.2%'}];
const nextWeek=[
  {title:'PPI m/m',country:'USD',date:'2026-12-15T08:30:00-05:00',impact:'High',forecast:'0.2%',previous:'0.3%'},
  {title:'Retail Sales m/m',country:'USD',date:'2026-12-16T08:30:00-05:00',impact:'High',forecast:'0.4%',previous:'0.1%'},
];
const fetcherFor=(routes:Record<string,unknown|number>):{fetcher:typeof fetch;calls:string[]}=>{
  const calls:string[]=[];
  const fetcher=(async(url:string)=>{calls.push(url);const body=routes[url];
    if(body===undefined||typeof body==='number')return new Response('',{status:typeof body==='number'?body:404});
    return new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}})}) as unknown as typeof fetch;
  return {fetcher,calls};
};

test('when the this-week feed has not rolled over, the next-week feed is used if it covers next week', async () => {
  const audit:WeeklyAudit[]=[];const {fetcher,calls}=fetcherFor({[FF_THIS_WEEK]:thisWeek,[FF_NEXT_WEEK]:nextWeek});
  const result=await collectCalendar(window,fetcher,audit);
  assert.equal(result.coversNextWeek,true);
  assert.deepEqual(result.events.map(item=>item.koreanTitle),['생산자물가(PPI·전월비)','소매판매(전월비)']);
  assert.deepEqual(calls,[FF_THIS_WEEK,FF_NEXT_WEEK]);
  assert.deepEqual(audit.map(row=>[row.sourceId,row.status,row.error]),[['forexfactory:thisweek','FAILED','FEED_NOT_YET_ON_NEXT_WEEK'],['forexfactory:nextweek','PASS',null]]);
});

test('a missing next-week feed leaves the gate holding exactly as before', async () => {
  const audit:WeeklyAudit[]=[];const {fetcher}=fetcherFor({[FF_THIS_WEEK]:thisWeek,[FF_NEXT_WEEK]:404});
  const result=await collectCalendar(window,fetcher,audit);
  assert.equal(result.coversNextWeek,false);
  assert.deepEqual(audit.map(row=>[row.sourceId,row.status,row.error]),[['forexfactory:thisweek','FAILED','FEED_NOT_YET_ON_NEXT_WEEK'],['forexfactory:nextweek','FAILED','HTTP_404']]);
});

test('a next-week feed that does not list next week is not used', async () => {
  const audit:WeeklyAudit[]=[];const {fetcher}=fetcherFor({[FF_THIS_WEEK]:thisWeek,[FF_NEXT_WEEK]:thisWeek});
  assert.equal((await collectCalendar(window,fetcher,audit)).coversNextWeek,false);
});

test('once the this-week feed is on next week, the next-week feed is not fetched', async () => {
  const audit:WeeklyAudit[]=[];const {fetcher,calls}=fetcherFor({[FF_THIS_WEEK]:nextWeek});
  const result=await collectCalendar(weekWindow('2026-12-13'),fetcher,audit);
  assert.equal(result.coversNextWeek,true);
  assert.deepEqual(calls,[FF_THIS_WEEK]);
});
