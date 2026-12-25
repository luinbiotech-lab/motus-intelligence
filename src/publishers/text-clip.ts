/**
 * MO-112 (12/24 AI article): the dek line was cut by character count with `slice(0,40)` and printed
 * '아마존웹서비스(AWS), 앤트로픽 Claude Fable 5.2·Myth'. A headline is shortened only at a boundary:
 *  1. an item boundary (', ', '·', '…'): the trailing item is dropped whole;
 *  2. otherwise a space, but never one that separates a name from its version number ('Fable 5.2') or leaves a
 *     connector ('및') at the end;
 *  3. otherwise nothing fits: null, and the caller leaves the line out instead of printing a fragment.
 * A cut that would keep less than half of max (only the company name) or leave an open bracket is not used.
 */
const ITEM=/, |·|…/g;
const balanced=(text:string)=>[['(',')'],['[',']'],['「','」'],['"','"']].every(([open,close])=>open===close?(text.split(open!).length-1)%2===0:text.split(open!).length===text.split(close!).length);
const clean=(text:string)=>text.replace(/[\s,·…:;\-–—]+$/u,'');
// A cut never ends on a connector that needs the dropped word ('… 확보 및', '… 또는').
const DANGLING=/(?:^| )(?:및|또는|등|와|과|대비|위한|통한)$/;

export function clipAtBoundary(input:string,max:number):string|null {
  const text=input.trim();
  if(text.length<=max)return text;
  const min=Math.ceil(max/2),ok=(cut:number)=>{const head=clean(text.slice(0,cut));return head.length>=min&&balanced(head)&&!DANGLING.test(head)?head:null};
  const items=[...text.matchAll(ITEM)].map(m=>m.index!).filter(cut=>cut<=max).reverse();
  for(const cut of items){const head=ok(cut);if(head)return head}
  const spaces=[...text.matchAll(/ /g)].map(m=>m.index!).filter(cut=>cut<=max&&!/^\d/.test(text.slice(cut+1))).reverse();
  for(const cut of spaces){const head=ok(cut);if(head)return head}
  return null;
}
