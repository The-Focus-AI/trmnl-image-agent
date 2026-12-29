export const marketEditorPage = siteOrigin => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Edit website · Cornwall Market</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<style>
*{box-sizing:border-box}
body{background:#faf9f3;color:#21261e;margin:0;font:17px/1.5 system-ui,sans-serif}
main{max-width:46rem;margin:auto;padding:1.4rem clamp(1rem,4vw,2.3rem) 4rem}
nav{display:flex;flex-wrap:wrap;gap:.75rem 1.2rem;align-items:center;border-bottom:1px solid #bfbdb3;padding-bottom:1rem;font-size:.9rem}
a{color:#1f523f;text-underline-offset:.2em}
nav a:first-child{font-weight:700;margin-right:auto}
h1,h2{font:normal clamp(2.4rem,6vw,3.6rem)/1.1 Georgia,serif;letter-spacing:-.035em;margin:2.2rem 0 1rem}
h2{font-size:1.85rem;margin-top:1.4rem}
label{font-weight:650}
textarea,button{font:inherit;color:inherit;border-radius:.4rem;padding:.65rem 1rem}
textarea{display:block;width:100%;min-height:9rem;resize:vertical;margin:.6rem 0 1rem;border:1px solid #76796d;background:white}
button{cursor:pointer;background:#204e3e;color:white;font-weight:600;border:0}
button:disabled{opacity:.6;cursor:wait}
#adjust{background:none;color:#204e3e;text-decoration:underline}
#timing{margin:1.3rem 0 1.5rem}
#through{display:block;background:white;color:inherit;max-width:100%;border:1px solid #76796d;border-radius:.4rem;font:inherit;padding:.45rem .65rem;margin:.4rem 0}
#deadline,#ends{color:#315344;font-size:1rem}
pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;margin:.7rem 0 1rem;padding:1.1rem;background:white;border-left:3px solid #204e3e}
summary{cursor:pointer;color:#315344}
#status{color:#873515}
#status:empty{display:none}
#examples{margin-top:2rem;border-top:1px solid #bfbdb3;padding-top:1rem}
#examples strong{display:block;margin:0 0 .7rem}
#examples button{border:1px solid #b3bfb2;background:white;color:#204e3e;font-weight:500;font-size:1rem;padding:.45rem .72rem;margin:.25rem .15rem .25rem 0}
#examples button:hover{background:#e6ede4}
@media(max-width:480px){nav a:first-child{width:100%}}
</style></head>
<body><main>
<nav>
  <a href="/shell/">← Market shell</a>
  <a href="${siteOrigin}/" target="_blank" rel="noopener noreferrer">View website ↗</a>
  <a href="/api/admin#review">Today’s Dispatch</a>
  <a href="/api/admin#newsletter">Weekly email</a>
</nav>
<h1>Edit website</h1>
<form id="edit">
<label for="request">What would you like to change?</label>
<textarea id="request" required maxlength="2000" placeholder="Add apple turnovers to pastries."></textarea>
<button id="preview">Preview change</button>
</form>
<p role="status" id="status"></p>
<section id="review" hidden>
<h2 tabindex="-1" id="heading">Review your change</h2>
<details><summary>Show what’s there now</summary><pre id="before"></pre></details>
<pre id="after"></pre>
<div id="timing" hidden>
  <label for="through">Last day to show this banner</label>
  <input type="date" id="through" required aria-describedby="deadline">
  <div id="deadline" aria-live="polite"></div>
</div>
<button id="confirm">Publish change</button><button id="adjust">Edit request</button>
</section>
<section id="saved" hidden>
<h2 id="result" tabindex="-1"></h2>
<p id="ends" hidden></p>
<p><a id="view"></a></p>
<p id="delivery" hidden>In Weekly email, choose Plain text and Copy text. Paste it into Squarespace Email Campaigns and send a test before sending to the list.</p>
<button id="again">Make another change</button>
</section>
<section id="examples">
<strong>Start with an example and change the details</strong>
<button data-example="Set the banner to “Closing at 3 pm this Friday.”">Post a notice</button>
<button data-example="Clear the banner.">Clear the banner</button>
<button data-example="Change only Sunday’s hours to 8 am–3 pm.">Hours</button>
<button data-example="Add apple turnovers to pastries.">Menu</button>
<button data-example="Set the catering notice to “Please order two days ahead.”">Catering</button>
<button data-example="Add Winter Reading to the calendar. January 9 at 4 pm, Cornwall Library.">Add an event</button>
<button data-example="Feature [paste the headline from Today’s Dispatch]">Feature a story</button>
<button data-example="Hold [paste the headline from Today’s Dispatch]">Hold a story</button>
<button data-example="Draft this week’s email. Open with “Apple turnovers are back.” Include three local events.">Newsletter</button>
</section>
</main><script>
const byId=id=>document.getElementById(id);
const request=byId('request');
const through=byId('through');
function endTime(day){
  const next=new Date(day+'T12:00:00Z');
  next.setUTCDate(next.getUTCDate()+1);
  return 'The banner comes down at 12:00 am on '+next.toLocaleDateString('en-US',
    {timeZone:'UTC',weekday:'long',month:'long',day:'numeric',year:'numeric'})+' (Cornwall time).';
}
through.oninput=()=>{
  byId('deadline').textContent=through.validity.valid ? endTime(through.value) : 'Choose today or a later date.';
};
const prefill=new URLSearchParams(location.hash.slice(1)).get('request');
if(prefill){
  history.replaceState(null,'',location.pathname);
  request.value=prefill.slice(0,request.maxLength);
  request.focus();
}
let token;
function show(panel,focus){
  for(const id of ['edit','examples','review','saved']) byId(id).hidden=(id==='examples'?'edit':id)!==panel;
  byId('status').textContent='';
  byId(focus).focus();
}
async function submit(body){
  const saving=!!body.token;
  byId('status').textContent=saving?'Saving…':'Preparing your preview…';
  document.querySelectorAll('button,textarea,input').forEach(x=>x.disabled=true);
  try{
    const res=await fetch('/api/market-editor',{method:'POST',headers:{'Content-Type':'application/json','x-dispatch-local':'1'},body:JSON.stringify(body)});
    if(!res.headers.get('Content-Type')?.includes('application/json'))throw new Error('Please sign in again.');
    const data=await res.json();
    if(!res.ok)throw new Error(data.error||'Please try again.');
    if(!saving){
      token=data.token;
      byId('before').textContent=data.before;
      byId('after').textContent=data.after;
      byId('timing').hidden=!data.banner;
      if(data.banner){
        through.min=data.banner.today;
        through.value=data.banner.through;
        byId('deadline').textContent=endTime(through.value);
      }
      byId('confirm').textContent=data.draft?'Save draft':'Publish change';
      document.querySelector('details').open=false;
      show('review','heading');
    }else{
      byId('result').textContent=data.draft?'Draft saved. No email sent.':data.refresh?'Saved. The Dispatch will update shortly.':'Change published.';
      byId('ends').hidden=!data.through;
      if(data.through)byId('ends').textContent=endTime(data.through);
      byId('view').href=data.url;
      byId('view').textContent=data.draft?'Open Weekly email':'View the page';
      byId('delivery').hidden=!data.draft;
      show('saved','result');
    }
  }catch(err){
    if(saving)show('edit','request');
    byId('status').textContent=err.message;
  }finally{
    document.querySelectorAll('button,textarea,input').forEach(x=>x.disabled=false);
  }
}
byId('edit').onsubmit=e=>{e.preventDefault();submit({request:request.value})};
byId('confirm').onclick=()=>{
  if(byId('timing').hidden)return submit({token});
  if(through.reportValidity())submit({token,through:through.value});
};
byId('adjust').onclick=()=>show('edit','request');
byId('again').onclick=()=>{request.value='';show('edit','request')};
document.querySelectorAll('#examples button').forEach(btn=>btn.onclick=()=>{
  request.value=btn.dataset.example;
  byId('status').textContent='';
  request.focus();
  const pos=request.value.indexOf('[');
  if(pos>=0)request.setSelectionRange(pos,request.value.length);
});
</script></body></html>`;
