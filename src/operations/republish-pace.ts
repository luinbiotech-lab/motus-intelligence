/**
 * MOT-120 (12/27): the owner-approved republish of old posts runs at most one post per run, at least 40 minutes after
 * the previous republish and at most 10 per KST day (approval 12/24). Until now only the chain script kept that pace;
 * when a resumed script lost its wait function, a republish went out 37 minutes after the previous one. The workflow
 * now refuses it itself, the same way the link fix refuses a run within 30 minutes (state WAIT).
 */
import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';

export const REPUBLISH_PACE={minIntervalMinutes:40,perDay:10} as const;
const kstDay=(iso:string)=>new Date(Date.parse(iso)+9*3600_000).toISOString().slice(0,10);

/** Every REPUBLISHED time recorded in the durable ledgers (data/operations/<date>/<category>/publish-ledger.jsonl). */
export async function republishedTimes(operationsRoot:string):Promise<string[]> {
  const out:string[]=[];
  let dates:string[]=[];try{dates=(await readdir(operationsRoot)).filter(name=>/^\d{4}-\d{2}-\d{2}$/.test(name))}catch{return out}
  for(const date of dates)for(const category of ['ai','us','korea']){
    let text='';try{text=await readFile(join(operationsRoot,date,category,'publish-ledger.jsonl'),'utf8')}catch{continue}
    for(const line of text.split(/\r?\n/)){if(!line.trim())continue;try{const entry=JSON.parse(line) as {event?:string;at?:string};if(entry.event==='REPUBLISHED'&&typeof entry.at==='string'&&Number.isFinite(Date.parse(entry.at)))out.push(entry.at)}catch{/* a broken line is not a republish */}}
  }
  return out.sort();
}

/** null when a republish may run now; otherwise why it must wait. */
export function republishPaceReason(times:string[],now:string,pace:{minIntervalMinutes:number;perDay:number}=REPUBLISH_PACE):string|null {
  const at=Date.parse(now);if(!Number.isFinite(at))return 'invalid clock';
  const past=times.map(Date.parse).filter(value=>Number.isFinite(value)&&value<=at);
  const last=past.length?Math.max(...past):null;
  if(last!==null&&at-last<pace.minIntervalMinutes*60_000)return `last REPUBLISHED ${((at-last)/60_000).toFixed(1)} min ago (< ${pace.minIntervalMinutes})`;
  const today=kstDay(now),count=past.filter(value=>kstDay(new Date(value).toISOString())===today).length;
  if(count>=pace.perDay)return `${count} republished today (KST ${today}, limit ${pace.perDay})`;
  return null;
}
