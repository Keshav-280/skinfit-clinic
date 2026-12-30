import { CONCERNS, VALUES } from "@/src/lib/grading/rules";

/** /ai-grades: what the AI made of each scan, with room for the staff grade beside it. */
const DATA = JSON.stringify({ concerns: CONCERNS, values: VALUES });

export const AI_GRADES_HTML = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>AI grades</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#FAF8F5;color:#1E1B31;font-family:system-ui,Segoe UI,Arial,sans-serif;font-size:15px}
main{max-width:980px;margin:0 auto;padding:16px}h1{font-size:24px;margin:8px 0}p{margin:6px 0;color:#5B66A1}
.card{background:#FFF;border-radius:16px;padding:14px;margin:12px 0;box-shadow:0 2px 10px rgba(36,42,95,.07)}
button{font:inherit;border:1px solid #5B66A1;background:#FFF;color:#242A5F;border-radius:22px;padding:8px 14px;cursor:pointer}
button.on{background:#242A5F;border-color:#242A5F;color:#FFF}
.scan{display:grid;grid-template-columns:300px 1fr;gap:14px}.scan img{width:100%;border-radius:12px;background:#F0EAE2;cursor:zoom-in}
.scan.big{grid-template-columns:1fr}.scan.big img{cursor:zoom-out}.go{background:#242A5F;border-color:#242A5F;color:#FFF;margin-top:8px}
table{width:100%;border-collapse:collapse}td,th{padding:5px 4px;text-align:left;border-top:1px solid #F0EAE2}
.g{display:inline-block;min-width:30px;text-align:center;border-radius:8px;padding:2px 8px;background:#E4E6F0;font-weight:700}
.pick button{padding:4px 10px;margin:1px}.bad{color:#C4694F}
@media(max-width:640px){.scan{grid-template-columns:1fr}}
</style></head><body><main>
<h1>AI grades</h1>
<p>A none, B mild, C moderate, D severe, X cannot tell. A trial: patients see none of this.</p>
<div class="card" id="top">Loading</div><div id="scans"></div>
</main><script>
const D=${DATA};
const $=(s)=>document.querySelector(s);
const esc=(s)=>String(s??"").replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let O=null,drawn="",view="set",done=false;
const picks={};
async function api(body){const r=await fetch("/api/ai-grades"+(body?"":"?view="+view+"&done="+(done?1:0)),{method:body?"POST":"GET",credentials:"same-origin",headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});if(r.status===401){location.reload();throw 0}if(!r.ok)throw new Error("Server error "+r.status);return r.json()}
const pct=(a,b)=>b?Math.round(a/b*100)+"%":"-";
/* what would be saved: your own tap if you made one, otherwise the AI grade */
const chosen=(s,k)=>(picks[s.key]||{})[k]||s.staff[k]||s.marks[k]||"";
const tab=(on,a,v,label)=>'<button data-a="'+a+'" data-v="'+v+'" class="'+(on?"on":"")+'">'+label+"</button> ";
function card(s){
  const head="<b>"+esc(s.name)+"</b>"+(view==="scans"?"<p>"+new Date(s.at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})+"</p>":"");
  let body="";
  if(s.status==="working")body="<p>Grading...</p>";
  else if(s.status==="failed")body='<p class="bad">Not graded: '+esc(s.error)+"</p>";
  else body="<table><tr><th></th><th>AI</th><th>Your grade</th></tr>"+D.concerns.map(([k,l])=>"<tr><td>"+l+'</td><td><span class="g">'+(s.marks[k]||"-")+'</span></td><td class="pick">'+D.values.map((v)=>'<button data-k="'+esc(s.key)+'" data-c="'+k+'" data-v="'+v+'" class="'+(chosen(s,k)===v?"on":"")+'">'+v+"</button>").join("")+"</td></tr>").join("")+"</table>"+(s.note?"<p>"+esc(s.note)+"</p>":"")
    +'<button class="go" data-ok="'+esc(s.key)+'">'+(done?"Save changes":"Correct, save")+"</button>";
  return '<div class="card scan"><img loading="lazy" alt="Face photo" src="/api/ai-grades/photo?key='+encodeURIComponent(s.key)+'"><div>'+head+body+"</div></div>";
}
function draw(){
  const sig=JSON.stringify([O,view,done,picks]);if(sig===drawn)return;drawn=sig;
  const ag=O.agreement.map((a)=>"<tr><td>"+a.label+"</td><td>"+a.photos+"</td><td>"+pct(a.same,a.photos)+"</td><td>"+pct(a.withinOne,a.photos)+"</td><td>"+(a.severe?a.severeMissed+" of "+a.severe:"-")+"</td></tr>").join("");
  const controls=view==="set"
    ?'<p><button data-a="set" class="'+(O.setOn?"on":"")+'">'+(O.setOn?"Grading... press to stop":"Grade the photo set with AI")+"</button></p><p>"+O.graded+" of "+O.photos+" photos graded by AI"+(O.failed?", "+O.failed+" failed":"")+". You have reviewed "+O.reviewed+".</p>"+(O.photos?"":'<p class="bad">There are no photos yet. Add them on the grading page.</p>')
    :'<p><button data-a="auto" class="'+(O.auto?"on":"")+'">Grade new scans: '+(O.auto?"on":"off")+'</button> <button data-a="recent">Grade the last 10 scans</button></p><p>'+O.graded+" scans graded. You have reviewed "+O.reviewed+".</p>";
  $("#top").innerHTML="<p>"+tab(view==="set","view","set","Photo set")+tab(view==="scans","view","scans","App scans")+"</p>"+controls
   +"<p>Grading sends the photos to OpenAI and costs money. "+O.tokens.toLocaleString("en-IN")+" tokens used so far.</p>"
   +(O.charts?"":'<p class="bad">No grading charts are loaded yet. Upload them on the grading page first, or the AI grades from the written rules alone.</p>')
   +"<table><tr><th>AI against your grades</th><th>Photos</th><th>Same</th><th>Within one</th><th>Severe called mild</th></tr>"+ag+"</table>"
   +"<p>"+tab(!done,"done","0","To review")+tab(done,"done","1","Reviewed")+"</p>";
  const big=new Set([...document.querySelectorAll(".scan.big img")].map((i)=>i.getAttribute("src")));
  $("#scans").innerHTML=O.items.map(card).join("")||'<div class="card">'+(done?"Nothing reviewed yet.":"Nothing waiting for review.")+"</div>";
  document.querySelectorAll(".scan img").forEach((i)=>{if(big.has(i.getAttribute("src")))i.parentElement.classList.add("big")});
}
async function load(){try{O=await api();draw()}catch(e){if(!O)$("#top").textContent="Could not load. Reload the page."}}
document.addEventListener("click",async(e)=>{
  if(e.target.matches(".scan img")){e.target.parentElement.classList.toggle("big");return}
  const b=e.target.closest("button");if(!b||!O)return;
  try{
    if(b.dataset.a==="view"){view=b.dataset.v;return load()}
    if(b.dataset.a==="done"){done=b.dataset.v==="1";return load()}
    if(b.dataset.a==="set"){if(!O.setOn&&!confirm("Send every ungraded photo of the set to OpenAI and grade it? This costs money."))return;await api({action:"set",on:!O.setOn});return load()}
    if(b.dataset.a==="auto"){if(!O.auto&&!confirm("Grade every new scan by itself? The face photos are sent to OpenAI."))return;await api({action:"auto",on:!O.auto});return load()}
    if(b.dataset.a==="recent"){if(!confirm("Send the photos of up to 10 scans to OpenAI and grade them?"))return;const r=await api({action:"recent"});alert(r.count?"Grading "+r.count+" scans. This takes a few minutes.":"Nothing left to grade.");return load()}
    if(b.dataset.c){(picks[b.dataset.k]||(picks[b.dataset.k]={}))[b.dataset.c]=b.dataset.v;draw();return}
    if(b.dataset.ok){const s=O.items.find((x)=>x.key===b.dataset.ok);const marks={};D.concerns.forEach(([k])=>{if(chosen(s,k))marks[k]=chosen(s,k)});await api({action:"staff",key:s.key,marks});delete picks[s.key];return load()}
  }catch(err){alert("Could not save. Try again.")}
});
load();setInterval(()=>{if(!document.hidden)load()},15000);
</script></body></html>`;
