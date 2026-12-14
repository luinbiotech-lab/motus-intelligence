import test from 'node:test';import assert from 'node:assert/strict';
import {buildMessage,announce} from './telegram-announce.mjs';
test('message = category label, published title, link; refuses foreign or missing links',()=>{
 assert.equal(buildMessage({category:'korea',title:' 12월 4일 코스피 마감 ',url:'https://motusnova.blogspot.com/2026/12/a.html'}),'[국내 증시 마감] 12월 4일 코스피 마감\nhttps://motusnova.blogspot.com/2026/12/a.html');
 assert.throws(()=>buildMessage({category:'ai',title:'x',url:'https://evil.example/a'}),{code:'BAD_URL'});
 assert.throws(()=>buildMessage({category:'ai',title:'',url:'https://motusnova.blogspot.com/a'}),{code:'NO_TITLE'});
});
test('announce posts to the channel and reports Telegram errors by status',async()=>{
 const calls=[];const ok=async(u,o)=>{calls.push({u,o});return {ok:true,status:200,json:async()=>({ok:true,result:{message_id:7}})};};
 assert.equal(await announce({token:'T',channel:'@c',text:'hi',fetch:ok}),7);
 assert.equal(calls[0].u,'https://api.telegram.org/botT/sendMessage');assert.equal(JSON.parse(calls[0].o.body).chat_id,'@c');
 await assert.rejects(announce({token:'T',channel:'@c',text:'hi',fetch:async()=>({ok:false,status:403,json:async()=>({ok:false,description:'bot is not a member'})})}),{code:'TELEGRAM_403'});
});
