/* The guest menu: for phones, the restaurant's website, and printing. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null&&text!=='')n.textContent=text;return n};
let seen='',tab='draft';
if(window.self!==window.top)document.body.classList.add('framed');

/* White-on-clear logos would vanish on a white page, so those get a dark backing. */
function suit(img){try{
 const c=document.createElement('canvas'),g=c.getContext('2d',{willReadFrequently:true});c.width=c.height=32;g.drawImage(img,0,0,32,32);
 const d=g.getImageData(0,0,32,32).data;let clear=0,n=0,light=0;
 for(let i=0;i<d.length;i+=4){if(d[i+3]<128)clear++;else{n++;light+=d[i]*.3+d[i+1]*.59+d[i+2]*.11}}
 if(clear>=20&&n&&light/n>200)img.classList.add('dark')}catch(e){}}

function item(b,M){
 const s=M.show,li=el('li',s.taps&&b.tap?'item':'item loose'),x=el('div','about'),f=el('p','facts');
 if(s.taps&&b.tap)li.append(el('span','tap',b.tap));
 x.append(el('h3','',b.name));if(s.makers&&b.maker)x.append(el('p','maker',b.maker));
 if(s.tags&&b.tag)f.append(el('span',/'?til\b|happy/i.test(b.tag)?'tag til':'tag',b.tag));
 if(s.tags&&b.nitro)f.append(el('span','tag nitro','Nitro'));
 if(s.styles&&b.style)f.append(el('span','',s.tags&&b.nitro?b.style.replace(/^nitro\s+(?=\S)/i,''):b.style));
 if(s.abv&&b.abv)f.append(el('b','',b.abv+'%'));
 if(s.ibu&&b.ibu)f.append(el('span','',b.ibu+' IBU'));
 if(s.ratings&&b.rating)f.append(el('b','','\u2605 '+b.rating));
 if(f.childNodes.length)x.append(f);
 if(b.note)x.append(el('p','words',b.note));
 let dl=null;const cost=b.prices?M.pours.map(p=>[p.label,b.prices[p.id]]).filter(p=>p[1]):[[b.size,b.price]];
 if(s.prices&&cost.some(p=>p[0]||p[1])){dl=el('dl','prices');cost.forEach(p=>{const d=el('div');d.append(el('dt','',p[0]),el('dd','',p[1]));dl.append(d)})}
 li.append(x);
 if(s.logos&&b.logo&&b.logo!=='none'){const i=el('img','art');i.alt='';i.loading='lazy';i.onload=()=>suit(i);i.onerror=()=>i.remove();i.src='/img/'+b.logo;li.append(i)}
 if(dl)li.append(dl);
 return li}
function list(rows,M){const u=el('ul','items');rows.forEach(b=>u.append(item(b,M)));return u}
function show(name){tab=name;$('note').hidden=name!=='draft'||!$('note').textContent;['draft','bottles'].forEach(t=>{$(t).hidden=t!==name;$('tab-'+t).setAttribute('aria-selected',t===name);$('tab-'+t).tabIndex=t===name?0:-1})}

function draw(M){
 document.title=M.title||'Beer list';$('title').textContent=M.title||'Beer list';
 $('logo').hidden=!M.logo;if(M.logo)$('logo').src='/img/'+M.logo;
 $('note').textContent=M.message;
 const draft=$('draft'),shelf=$('bottles');draft.textContent=shelf.textContent='';
 draft.append(M.beers.length?list(M.beers,M):el('p','empty','The draft list is being updated. Ask your bartender what\u2019s on.'));
 const parts=[];M.bottles.forEach(b=>{const last=parts[parts.length-1];last&&last[0]===b.section?last[1].push(b):parts.push([b.section,[b]])});
 parts.forEach(p=>shelf.append(el('h2','',p[0]),list(p[1],M)));
 shelf.className=parts.length?'full':'';$('tabs').hidden=!parts.length;show(parts.length?tab:'draft');
 /* Always the restaurant's own time, wherever the reader is. */
 const when=M.updated?new Date(M.updated*1000).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'';
 $('foot').textContent=[when&&'Updated '+when+'.',M.credit&&'Beer details from Catalog.beer, CC BY 4.0.'].filter(Boolean).join(' ')}

async function load(){
 try{const r=await fetch('/api/menu');if(!r.ok)throw 0;const raw=await r.text();if(raw!==seen){const M=JSON.parse(raw);seen=raw;draw(M)}}
 catch(e){if(!seen){$('draft').textContent='';$('draft').append(el('p','empty','The list didn\u2019t load. Check your connection. This page will keep trying.'))}}
 setTimeout(load,seen?60000:8000)}
['draft','bottles'].forEach(t=>{$('tab-'+t).onclick=()=>show(t);
 $('tab-'+t).onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){const o=t==='draft'?'bottles':'draft';show(o);$('tab-'+o).focus()}}});
show('draft');load();
})();
