// A checked correction of one already published post (same address). content/features/<slug>/correction.json names the
// post, the exact article strings to swap and the note shown to readers; anything that no longer matches is a HOLD.
export interface PostCorrection {postId:string;url:string;title:{from:string;to:string};note:string;replacements:Array<{from:string;to:string}>}

export function applyCorrection(content:string,correction:PostCorrection):{html:string;problems:string[]} {
  const problems:string[]=[];
  if(!correction.replacements.length)problems.push('NO_REPLACEMENTS');
  if(content.includes('data-revision-note'))problems.push('ALREADY_CORRECTED');
  // Blogger may hand stored punctuation back as numeric entities.
  let html=content.replace(/&#(\d+);/g,(whole,code)=>Number(code)>127?String.fromCodePoint(Number(code)):whole);
  correction.replacements.forEach((item,index)=>{
    const found=html.split(item.from).length-1;
    if(found!==1)problems.push(`REPLACEMENT_${index}_FOUND_${found}`);
    else html=html.replace(item.from,()=>item.to);
  });
  return {html,problems};
}
