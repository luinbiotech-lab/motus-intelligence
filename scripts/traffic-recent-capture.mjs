// MOT-123(12/27): 유입 측정이 46초 간격으로 두 번 돌아 조회수 구간이 흐려졌다. 같은 분석 날짜의 측정이 30분 안에
// 있으면 다시 수집하지 않는다. 읽을 수 없거나 시각이 없으면 수집한다(막히지 않는 쪽).
import {readFileSync,appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const RECENT_MINUTES=30;

export function recentCapture(text,now=Date.now()){
  let at=null;try{at=JSON.parse(text)?.pageviews?.capturedAt??null;}catch{return null;}
  const age=at?(now-Date.parse(at))/60000:NaN;
  return age>=0&&age<RECENT_MINUTES?at:null;
}

if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  let at=null;try{at=recentCapture(readFileSync(process.argv[2],'utf8'));}catch{}
  const skip=Boolean(at)&&process.env.FORCE!=='true';
  if(skip)console.log(`::notice title=Traffic already captured::captured at ${at}, within ${RECENT_MINUTES} minutes. Read ops-data instead, or dispatch with force=true.`);
  if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,`skip=${skip}\n`);
}
