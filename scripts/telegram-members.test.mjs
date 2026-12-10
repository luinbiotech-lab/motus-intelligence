import test from 'node:test';import assert from 'node:assert/strict';
import {memberCount,record} from './telegram-members.mjs';
test('member count is read and the owner and bot are excluded from subscribers',async()=>{
 let url='';const fetch=async u=>{url=u;return {ok:true,json:async()=>({ok:true,result:7})}};
 assert.equal(await memberCount({token:'TOKEN_XYZ',channel:'@motus_briefing',fetch}),7);
 assert.match(url,/getChatMemberCount\?chat_id=%40motus_briefing$/);
 const r=record({channel:'@motus_briefing',count:7,at:'x'});assert.equal(r.subscribers,5);assert.equal(JSON.stringify(r).includes('TOKEN_XYZ'),false);
});
test('an API error throws a coded error without the token',async()=>{
 const fetch=async()=>({ok:false,status:403,json:async()=>({ok:false,description:'Forbidden: bot is not a member'})});
 await assert.rejects(memberCount({token:'SECRET',channel:'@c',fetch}),e=>e.code==='TELEGRAM_403'&&!String(e.message+e.description).includes('SECRET'));
});
