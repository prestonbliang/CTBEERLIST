/* The phone page: beers, look and setup. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null&&text!=='')n.textContent=text;return n};
const btn=(text,cls,fn)=>{const b=el('button',cls,text);b.type='button';b.onclick=fn;return b};
const FILL={straw:'#f3dd7c',gold:'#eebb3c',hazy:'#f2a93b',amber:'#d9822b',copper:'#b9562a',red:'#c23a4b',brown:'#7a4526',black:'#1d1210'};
const CUPS={taster:'M12 40 L10.5 26 L21.5 26 L20 40 Z',tulip:'M11 40 L21 40 M16 40 L16 34 M10 20 C8 34 24 34 22 20 Z',
 goblet:'M10 40 L22 40 M16 40 L16 33 M8 14 C5 37 27 37 24 14 Z',
 pint:'M10 40 L7 10 L25 10 L22 40 Z',stein:'M5 40 L5 5 L21 5 L21 40 Z M21 13 L27 13 L27 31 L21 31 M10 12 L10 33 M16 12 L16 33'};
let pin='',S=null,aim=null,look=null,searchNo=0,searchTimer=0,toastTimer=0;
const memory={get(){try{return localStorage.getItem('tap-pin')||''}catch(e){return''}},set(v){try{v?localStorage.setItem('tap-pin',v):localStorage.removeItem('tap-pin')}catch(e){}}};

/* ---------- talking to the server ---------- */
async function api(name,body,raw){
 let r,j;
 try{r=await fetch('/api/'+name,{method:'POST',cache:'no-store',headers:{'X-Pin':pin},body:raw||JSON.stringify(body||{})});j=await r.json()}
 catch(e){throw new Error("Can't reach the beer list. Check this phone's Wi-Fi or internet.")}
 if(r.status===403){signOut(j.error);throw new Error(j.error)}
 if(!r.ok)throw new Error(j.error);
 return j}
function toast(text,wrong,undo){
 const t=$('toast');clearTimeout(toastTimer);t.textContent='';t.append(el('span','',text));
 if(undo)t.append(btn('Undo','',async()=>{t.className='';try{take(await api('undo',{undo}));toast('Put back')}catch(e){toast(e.message,true)}}));
 t.className='on'+(wrong?' wrong':'');toastTimer=setTimeout(()=>t.className='',undo?9000:wrong?15000:5000)}
async function busy(button,work){button.disabled=true;try{await work()}catch(e){toast(e.message,true)}finally{button.disabled=false}}
function signOut(why){memory.set('');pin='';if($('sheet').open)$('sheet').close();$('app').hidden=true;$('gate').hidden=false;$('pinnote').textContent=why||''}
async function signIn(value){pin=value;take(await api('login'));memory.set(pin);$('gate').hidden=true;$('app').hidden=false;$('pinnote').textContent='';go('beers')}
function take(state){S=state;drawTaps();drawShelf()}

/* ---------- small pieces ---------- */
function suit(img){try{
 const c=document.createElement('canvas'),g=c.getContext('2d',{willReadFrequently:true});c.width=c.height=32;g.drawImage(img,0,0,32,32);
 const d=g.getImageData(0,0,32,32).data;let clear=0,seen=0,light=0;
 for(let i=0;i<d.length;i+=4){if(d[i+3]<128)clear++;else{seen++;light+=d[i]*.3+d[i+1]*.59+d[i+2]*.11}}
 if(clear>=20&&seen&&light/seen>200)img.classList.add('dark')}catch(e){}}
function pic(b){
 const blank=()=>{const p=el('span','pic blank'),i=el('i');i.style.background=FILL[b.color]||FILL.gold;p.append(i);return p};
 if(!b.logo||b.logo==='none')return blank();
 const img=el('img','pic');img.alt='';img.onload=()=>suit(img);img.onerror=()=>img.replaceWith(blank());img.src='/img/'+b.logo;return img}
function cup(shape){const NS='http://www.w3.org/2000/svg',s=document.createElementNS(NS,'svg'),p=document.createElementNS(NS,'path');
 s.setAttribute('viewBox','0 0 32 42');s.setAttribute('class','cup');s.setAttribute('aria-hidden','true');p.setAttribute('d',CUPS[shape]);s.append(p);return s}
const stats=b=>[b.style,b.abv&&b.abv+'% ABV'].filter(Boolean).join(', ');
const priced=b=>S.pours.filter(p=>b.prices&&b.prices[p.id]).map(p=>b.prices[p.id]).join('  ');
const hinted=b=>priced({prices:b.suggest});
const bare=price=>String(price||'').replace(/^\$/,'');
const freeTaps=()=>S.taps.filter(t=>!S.beers.some(b=>b.tap===t));

/* ---------- the tap list ---------- */
function drawTaps(){
 const box=$('taps');box.textContent='';
 if(!S.beers.length&&S.starter){
  const s=el('div','start');s.append(el('p','','Start with the '+S.starter+' beers from the restaurant\'s website menu, with their taps and prices. Then change whatever has moved since December 24.'));
  s.append(btn('Load those '+S.starter+' beers','go',e=>busy(e.target,async()=>{take(await api('start'));toast(S.beers.length+' beers are on the TV',false,S.undo);fillLogos()})));box.append(s)}
 if(!S.beers.length)box.append(el('p','tell',S.starter?'Or touch a tap to add beers one at a time.':'Touch a tap to put a beer on it.'));
 if(S.sheet&&S.sheet.text&&Date.now()/1000-S.sheet.when<86400){
  const at=new Date(S.sheet.when*1000).toLocaleString('en-US',{timeZone:'America/Los_Angeles',weekday:'short',hour:'numeric',minute:'2-digit'}),n=el('div','fromsheet');
  n.append(el('p','','From the tap sheet, '+at+'. '+S.sheet.text+'.'));
  if(S.undo&&S.undo===S.sheet.undo)n.append(btn('Undo','link',e=>busy(e.target,async()=>{take(await api('undo',{undo:S.undo}));toast('Put back')})));
  box.append(n)}
 drawBackups(box);
 const nitro=S.nitro||[];let gas=false;
 for(const t of S.taps){
  const n=nitro.includes(t);if(n!==gas){gas=n;box.append(el('p','group',n?'Nitro':'Other taps'))}
  const b=S.beers.find(x=>x.tap===t);
  const line=btn('','tapline'+(b?'':' empty'),()=>b?openSheet(b):takeAim({tap:t}));
  line.append(el('span','badge',t));
  if(b){const x=el('span','txt'),has=priced(b);line.append(pic(b));x.append(el('b','',b.name),el('span','',b.maker));if(b.tag)x.append(el('span',/'?til\b|happy/i.test(b.tag)?'taglet til':'taglet',b.tag));x.append(el('span',has?'':'missing',has||(hinted(b)?'Check the suggested prices: '+hinted(b):'No prices yet')));if(!b.abv)x.append(el('span','missing','No ABV yet'));line.append(x)}
  else line.append(el('span','txt',n?'Empty. Add a nitro beer':'Empty. Add a beer'));
  box.append(line)}}
/* Kegs in the cooler: the black beers in the tap sheet's Back-Up columns. Prices entered here go up with the beer. */
let backupsOpen=true;
const waiting=()=>(S.backups||[]).filter(b=>!b.on);
function drawBackups(box){
 const list=S.backups||[];if(!list.length)return;
 const need=waiting().filter(b=>!priced(b)).length,d=el('details','backups');d.open=backupsOpen;d.ontoggle=()=>{backupsOpen=d.open};
 const s=el('summary','','Back-ups: '+list.length+(list.length===1?' beer':' beers'));if(need)s.append(' ',el('span','need',need+(need===1?' needs prices':' need prices')));d.append(s);
 d.append(el('p','tell','These kegs are in the cooler but not on tap. Enter prices now, and they go on the TV together with the beer.'));
 list.forEach(b=>{const on=b.on&&S.beers.find(x=>x.tap===b.on),line=btn('','tapline',()=>on?openSheet(on):openBackup(b)),x=el('span','txt'),has=priced(b);
  line.append(el('span','badge next',b.tap),pic(b));x.append(el('b','',b.name),el('span','',b.maker));
  if(b.on)x.append(el('span','','Another keg of what\'s on tap '+b.on+' now'));
  x.append(el('span',has?'':'missing',has||(hinted(b)?'Check the suggested prices: '+hinted(b):'No prices yet')));
  if(!b.abv)x.append(el('span','missing','No ABV yet'));line.append(x);d.append(line)});
 box.append(d,el('p','group','On tap'))}
function openBackup(b){
 const now=S.backups.find(x=>x.id===b.id)||b,hint=!priced(now)&&!!hinted(now),prices=Object.assign({},hint?now.suggest:now.prices),was=Object.assign({},prices);
 const d=$('sheet');d.textContent='';const f=el('form','sheet');d.append(f);
 const top=el('div','top');top.append(el('span','','Back-up for tap '+now.tap),btn('Close','link',()=>d.close()));f.append(top);
 const hero=el('div','hero'),words=el('div'),h=el('h2','',now.name);h.id='sheetname';words.append(h,el('p','',now.maker),el('p','',stats(now)));hero.append(pic(now),words);f.append(hero);
 f.append(priceBoxes(prices,'',hint?'Suggested from what similar kegs sell for. Fix any that are wrong, then touch Save prices. They go on the TV when the beer is tapped.':'They go on the TV when the beer is tapped.'));
 const s=el('div','stack');s.append(btn('It\'s tapped, put it on tap '+now.tap+' now','',()=>{go('beers');takeAim({tap:now.tap,old:S.beers.find(x=>x.tap===now.tap)});openSheet(Object.assign({},now,{prices}),true)}));f.append(s);
 const base=el('div','base'),save=el('button','go','Save prices');base.append(save);f.append(base);
 f.onsubmit=e=>{e.preventDefault();busy(save,async()=>{take(await api('early',{id:now.id,prices,was}));d.close();toast('Saved. The prices go up when '+now.name+' is tapped',false,S.undo)})};
 if(!d.open){d.showModal();history.pushState({sheet:1},'')}
 d.scrollTop=0;document.activeElement&&document.activeElement.blur()}
/* The price of each pour, with the prices other beers have one touch away. Fills in `prices`. */
function priceBoxes(prices,except,tell){
 const money=el('fieldset');money.append(el('legend','','Prices'));if(tell)money.append(el('p','tell',tell));const grid=el('div','prices'),boxes={};
 S.pours.forEach(p=>{const l=el('label'),i=el('input');l.append(cup(p.shape),el('span','',p.label));i.inputMode='decimal';i.autocomplete='off';i.maxLength=10;i.value=bare(prices[p.id]);i.oninput=()=>prices[p.id]=i.value;i.onfocus=()=>i.select();l.append(i);boxes[p.id]=i;grid.append(l)});
 money.append(grid);
 const sets=new Map();S.beers.forEach(x=>{const k=JSON.stringify(x.prices);if(priced(x)&&x.id!==except)sets.set(k,(sets.get(k)||0)+1)});
 if(sets.size){const c=el('div','chips');[...sets].sort((a,z)=>z[1]-a[1]).slice(0,4).forEach(([k])=>{const set=JSON.parse(k);c.append(btn(priced({prices:set}),'',()=>S.pours.forEach(p=>{prices[p.id]=set[p.id]||'';boxes[p.id].value=bare(set[p.id])})))});money.append(el('p','group','Or use the same prices as another beer'),c)}
 return money}
/* After loading a whole list, look for each brewery's logo in turn. Nobody has to wait for it. */
async function fillLogos(){
 const makers=new Map();S.beers.concat(S.bottles).forEach(b=>{if(!b.logo&&b.maker&&!makers.has(b.maker))makers.set(b.maker,b.id)});
 const todo=[...makers.values()],lane=async()=>{while(todo.length){try{take(await api('fill',{id:todo.shift()}))}catch(e){}}};
 await Promise.all([lane(),lane(),lane()])}

/* ---------- bottles and cans ---------- */
function drawShelf(){
 const box=$('shelf');box.textContent='';let last='';
 if(!S.bottles.length)box.append(el('p','tell','None yet.'));
 S.bottles.forEach(b=>{
  if(b.section!==last)box.append(el('p','group',last=b.section));
  const line=btn('','tapline',()=>openBottle(b)),x=el('span','txt');line.append(pic(b));
  x.append(el('b','',b.name),el('span','',b.maker),el('span',b.price?'':'missing',[b.size,b.price||'No price yet'].filter(Boolean).join('  ')));line.append(x);box.append(line)})}
$('addbottle').onclick=()=>{go('beers');takeAim({bottle:true})};
const SIZES=['12 oz can','16 oz can','12 oz bottle','500 ml bottle','750 ml bottle'];
function pick(label,list,now,set){
 const f=el('fieldset'),c=el('div','chips');f.append(el('legend','',label));
 list.forEach(v=>{const k=btn(v,'',()=>{set(v);c.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===k))});k.setAttribute('aria-pressed',v===now);c.append(k)});f.append(c);return f}
function openBottle(source,isNew){
 const b=Object.assign({name:'',maker:'',style:'',abv:'',ibu:'',size:'',price:'',section:'',note:'',logo:''},source);if(isNew){delete b.id;b.price='';b.size=b.section=''}else b.was=b.price
 const d=$('sheet');d.textContent='';const f=el('form','sheet');d.append(f);
 const top=el('div','top'),h=el('h2','',isNew?'New bottle or can':b.name);h.id='sheetname';top.append(h,btn('Close','link',()=>d.close()));f.append(top);
 const field=(key,label,opts)=>{const l=el('label','field',label),i=el('input');Object.assign(i,{autocomplete:'off',value:b[key]||''},opts);i.oninput=()=>b[key]=i.value;l.append(i);return l};
 const row=(...n)=>{const p=el('div','pair');p.append(...n);return p};
 if(!isNew){const s=el('div','stack');s.append(btn('Sold out, take it off','danger',e=>busy(e.target,async()=>{take(await api('bottle_off',{id:b.id}));d.close();toast(b.name+' is off the menu',false,S.undo)})));f.append(s)}
 f.append(field('name','Beer',{maxLength:80}),field('maker','Brewery',{maxLength:80}),field('style','Type of beer',{maxLength:60}),row(field('abv','ABV %',{inputMode:'decimal'}),field('price','Price',{inputMode:'decimal',maxLength:10})));
 const size=field('size','Size, if it\'s none of these',{maxLength:24});
 f.append(pick('Size',SIZES,b.size,v=>b.size=size.querySelector('input').value=v),size,pick('Which part of the menu?',[...new Set(S.sections.concat(S.bottles.map(x=>x.section)))],b.section,v=>b.section=v),field('note','A few words about it',{maxLength:200,placeholder:'Optional'}));
 const base=el('div','base'),save=el('button','go',isNew?'Put it on the menu':'Save changes');base.append(save);f.append(base);
 f.onsubmit=e=>{e.preventDefault();busy(save,async()=>{
  if(!b.name.trim())throw new Error('Give the beer a name.');
  if(!b.section)throw new Error('Pick which part of the menu it goes in.');
  take(await api('bottle',b));d.close();takeAim(null);go('bottles');toast(isNew?b.name+' is on the menu':'Saved',false,S.undo);
  const mine=S.bottles.find(x=>x.name===b.name.trim()&&!x.logo&&x.maker);if(mine)api('fill',{id:mine.id}).then(take,()=>{})})};
 if(!d.open){d.showModal();history.pushState({sheet:1},'')}
 d.scrollTop=0;document.activeElement&&document.activeElement.blur()}

function takeAim(next){
 aim=next;$('aim').hidden=!aim;$('results').textContent='';$('q').value='';
 if(aim)$('aimtext').textContent=aim.bottle?'Adding a bottle or can':aim.old?'Tap '+aim.tap+': swapping out '+aim.old.name:'Adding to tap '+aim.tap;
 $('qlabel').textContent=aim?"What's the new beer?":'Type a beer name';
 $('taps').hidden=!!aim;$('results').hidden=!aim;
 if(aim){window.scrollTo(0,0);$('q').focus();search()}}

/* ---------- search ---------- */
function hit(b,known){
 const h=btn('','hit',()=>b.backup&&!aim?openBackup(b):b.on&&!aim?openSheet(S.beers.find(x=>x.id===b.id)||b):openSheet(b,true)),x=el('span','txt');
 if(known||b.logo)h.append(pic(b));
 x.append(el('b','',b.name),el('span','',b.maker));if(stats(b)||!known)x.append(el('span','',stats(b)+(b.abv?'':(stats(b)?', ':'')+'ABV not on file')));
 if(b.on)x.append(el('span','','On tap '+b.tap+' now'));if(b.backup)x.append(el('span','','Back-up in the cooler'+(priced(b)?', '+priced(b):'')));
 if(b.source)x.append(el('span','','From '+b.source));
 h.append(x);return h}
function search(online){
 clearTimeout(searchTimer);
 const q=$('q').value.trim(),mine=++searchNo,box=$('results');
 if(!q){box.textContent='';box.hidden=!aim;$('taps').hidden=!!aim;if(aim){box.append(el('p','tell','Start typing and pick the beer from the list.'));if(!aim.bottle&&waiting().length){const near=waiting().sort((a,z)=>(z.tap===aim.tap)-(a.tap===aim.tap));box.append(el('p','group','Back-ups in the cooler'));near.forEach(b=>box.append(hit(Object.assign({},b,{backup:true}),true)))}}return}
 $('taps').hidden=true;box.hidden=false;
 const run=async(on,web)=>{
  if(on||web){box.textContent='';box.append(el('p','tell',web?'Looking on the web. This takes 10 to 30 seconds.':'Searching online. This can take a while.'))}
  let r;try{r=await api('search',{q,online:on,web})}catch(e){if(mine===searchNo){box.textContent='';box.append(el('p','bad',e.message))}return}
  if(mine!==searchNo)return;
  box.textContent='';
  if(r.past.length){box.append(el('p','group',"Beers you've had"));r.past.forEach(b=>box.append(hit(b,true)))}
  if(r.found.length){if(web)box.append(el('p','group','Found on the web. Check it before it goes up.'));else if(r.past.length)box.append(el('p','group','More beers'));r.found.forEach(b=>box.append(hit(b)))}
  if(r.note)box.append(el('p','bad',r.note));
  else if(!r.past.length&&!r.found.length)box.append(el('p','tell','No match for "'+q+'". Check the spelling, or add the brewery name.'));
  const more=el('div','stack');
  if(!web&&S.web&&q.length>2)more.append(btn('Not here? Look it up on the web',!r.past.length&&!r.found.length?'go':'',()=>{searchNo++;search('web')}));
  else if(!on&&!web&&S.lookup&&q.length>2)more.append(btn('Not here? Search online (slower)','',()=>{searchNo++;search(true)}));
  const start=r.start||{name:q,maker:''},exact=r.found.concat(r.past).some(b=>b.name.toLowerCase()===start.name.toLowerCase());
  const add=btn(exact||!start.maker?"Can't find it? Type it in":'Add "'+start.name+'" by '+start.maker,!r.past.length&&!r.found.length&&(web||!S.web)?'go':'',()=>openSheet({name:start.name,maker:start.maker},true,true));more.append(add);
  if(start.maker&&!exact)more.append(btn('Type it in myself','',()=>openSheet({name:q},true,true)));box.append(more)};
 if(online==='web')run(false,true);else if(online)run(true);else searchTimer=setTimeout(()=>run(false),200)}

/* ---------- one beer ---------- */
function openSheet(source,isNew,manual){
 if(aim&&aim.bottle)return openBottle(source,true);
 const old=aim&&aim.old,b=Object.assign({name:'',maker:'',style:'',abv:'',ibu:'',rating:'',color:'',logo:'',site:'',tag:'',note:''},source,{prices:Object.assign({},source.prices)});
 const free=freeTaps();let picked=false,pics=null;
 /* A beer from the tap sheet arrives without prices. Offer the suggested ones; they only count once someone saves. */
 const hint=!isNew&&!priced(b)&&!!hinted(b);if(hint)b.prices=Object.assign({},b.suggest);
 /* What this form opened with, so saving something else never puts back a price a coworker has just changed. */
 if(!isNew)b.was=Object.assign({},b.prices);
 if(isNew){delete b.id;
  /* A back-up brings the prices entered for it early, or the suggested ones. */
  const low=t=>String(t||'').toLowerCase(),kept=waiting().find(x=>low(x.name)===low(b.name)&&low(x.maker)===low(b.maker));
  if(kept&&!S.pours.some(p=>b.prices[p.id]))b.prices=Object.assign({},priced(kept)?kept.prices:kept.suggest);
  b.tap=aim?aim.tap:free[0]||'';
  if(!S.pours.some(p=>b.prices[p.id])&&old)b.prices=Object.assign({},old.prices)}
 const d=$('sheet');d.textContent='';const f=el('form','sheet');d.append(f);
 const top=el('div','top'),title=el('span','',isNew?'New beer':'Tap '+b.tap);top.append(title,btn('Close','link',()=>d.close()));f.append(top);
 const hero=el('div','hero'),words=el('div'),h=el('h2');h.id='sheetname';let face=pic(b);const maker=el('p'),line=el('p');words.append(h,maker,line);hero.append(face,words);f.append(hero);
 const show=()=>{h.textContent=b.name||'New beer';maker.textContent=b.maker;line.textContent=stats(b);const n=pic(b);face.replaceWith(n);face=n};show();

 if(!isNew){const s=el('div','stack');
  s.append(btn('Swap for a new beer','go',()=>{d.close();go('beers');takeAim({tap:source.tap,old:source})}),
   btn('Keg is empty, take it off','danger',e=>busy(e.target,async()=>{take(await api('remove',{id:b.id}));d.close();toast(b.name+' is off the TV',false,S.undo)})));f.append(s)}

 const money=priceBoxes(b.prices,b.id,hint?'Suggested from what similar kegs sell for. They aren\'t on the TV yet. Fix any that are wrong, then touch Save changes.':'');

 const more=el('details');more.append(el('summary','',manual?'Beer details':'Change details, label or logo'));const lost=isNew&&!manual&&!b.abv;more.open=!!manual||lost;
 const field=(key,label,opts)=>{const l=el('label','field',label),i=el('input');Object.assign(i,{autocomplete:'off',value:b[key]||''},opts);i.oninput=()=>{b[key]=i.value;if(key==='style'||key==='name')b.color='';show()};l.append(i);return l};
 if(lost)more.append(el('p','tell',"This beer's ABV isn't on file. Copy it from the keg or can, or tap Google below. You only do this once per beer."));
 more.append(field('name','Beer',{maxLength:80}));
 const mk=field('maker','Brewery',{maxLength:80}),mi=mk.querySelector('input'),sug=el('div','suggest');let mt=0;
 const spot=el('div','spot'),first=b.logo;let auto='',look=0,lt=0;spot.setAttribute('aria-live','polite');spot.hidden=true;
 /* Typing the brewery finds its logo. A logo someone chose themselves is never replaced. */
 const spotted=(text,id)=>{spot.hidden=!text;spot.textContent='';if(id)spot.append(pic({logo:id}));if(text)spot.append(el('span','',text))};
 async function matchLogo(){
  const name=mi.value.trim(),turn=++look;clearTimeout(lt);
  if(picked||name.length<3){spotted('');return}
  spotted('Looking for the logo');let r;
  try{r=await api('logos',{maker:name,site:b.site,quick:true})}catch(e){if(turn===look)spotted('');return}
  if(turn!==look||picked)return;
  if(r.best){b.logo=auto=r.best;pics=[...new Set([...r.logos,...(first&&first!=='none'?[first]:[])])];spotted("Found their logo. To change it, see Logo below.",r.best)}
  else{if(b.logo===auto)b.logo=first||'';pics=r.logos;spotted(r.logos.length?'Pick their logo below.':'No logo found. You can add a photo below.')}
  show();drawLogos()}
 mi.addEventListener('input',()=>{b.site='';look++;clearTimeout(mt);clearTimeout(lt);
  if(auto&&b.logo===auto){b.logo=auto='';show()}spotted('');
  lt=setTimeout(matchLogo,900);
  mt=setTimeout(async()=>{const q=mi.value;let r;try{r=await api('breweries',{q})}catch(e){return}if(q!==mi.value)return;sug.textContent='';
  r.breweries.slice(0,4).forEach(x=>sug.append(btn(x.name+(x.where?' ('+x.where+')':''),'',()=>{b.maker=mi.value=x.name;b.site=x.site;sug.textContent='';show();matchLogo()})))},250)});
 /* Opens a normal web search, so staff can read off the style and ABV for free. */
 const web=el('a','button','Find its style and ABV on Google');web.target='_blank';web.rel='noreferrer';
 const aimWeb=()=>{web.href='https://www.google.com/search?q='+encodeURIComponent([b.maker,b.name,'beer style ABV'].filter(Boolean).join(' '))};
 more.addEventListener('input',aimWeb);web.addEventListener('pointerdown',aimWeb);aimWeb();
 more.append(mk,spot,sug,web,field('style','Type of beer',{maxLength:60,placeholder:'Example: Hazy IPA'}));
 const three=el('div','pair');three.append(field('abv','ABV %',{inputMode:'decimal'}),field('rating','Rating out of 5',{inputMode:'decimal',placeholder:'Optional'}));more.append(three,field('ibu','IBU (bitterness)',{inputMode:'numeric',placeholder:'Optional'}));

 const badge=field('tag','Label on the TV',{maxLength:16,placeholder:'Optional'}),labels=el('div','chips');
 [...new Set(S.beers.map(x=>x.tag).filter(Boolean).concat(['New','Last keg']))].slice(0,5).forEach(v=>labels.append(btn(v,'',()=>{badge.querySelector('input').value=b.tag=v})));
 more.append(badge,labels,field('note','A few words for the website menu',{maxLength:200,placeholder:'Optional'}));
 more.append(el('p','group','Logo'));const row=el('div','logos'),said=el('p','tell');more.append(row,said);
 const drawLogos=()=>{row.textContent='';const ids=[...new Set([...(b.logo&&b.logo!=='none'?[b.logo]:[]),...(pics||[])])];
  ids.forEach((id,n)=>{const c=btn('','',()=>{b.logo=id;picked=true;show();drawLogos()});c.setAttribute('aria-label','Logo choice '+(n+1));c.setAttribute('aria-pressed',b.logo===id);c.append(pic({logo:id}));row.append(c)});
  const none=btn('','',()=>{b.logo='none';picked=true;show();drawLogos()});none.setAttribute('aria-label','No logo, show a glass');none.setAttribute('aria-pressed',b.logo==='none');none.append(pic({color:b.color}));row.append(none)};
 async function loadLogos(){said.textContent='Looking for logos on the brewery website';
  try{const r=await api('logos',{maker:b.maker,site:b.site});pics=r.logos;if(!b.logo&&!picked&&r.best)b.logo=r.best;said.textContent=r.logos.length?'':'No logo found. You can add a photo.'}catch(e){said.textContent=''}
  show();drawLogos()}
 more.append(uploader('Use a photo',600,true,id=>{b.logo=id;picked=true;spotted('');pics=[id,...(pics||[])];show();drawLogos()}));drawLogos();
 more.addEventListener('toggle',()=>{if(more.open&&!pics&&b.maker)loadLogos()});

 const where=el('fieldset');where.append(el('legend','','Which tap?'));const keys=el('div','keys');
 S.taps.forEach(t=>{const own=t===b.tap||(aim&&t===aim.tap),k=btn(t,'',()=>{b.tap=t;keys.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x.textContent===t))});k.setAttribute('aria-pressed',t===b.tap);k.disabled=!own&&!free.includes(t);keys.append(k)});where.append(keys);
 if(manual)f.append(more,money);else f.append(money,more);
 if(isNew&&aim){/* the tap was already chosen */}else if(isNew)f.insertBefore(where,f.children[2]);else more.append(where);

 const base=el('div','base'),save=el('button','go',isNew?'Put it on the TV':'Save changes');base.append(save);f.append(base);
 f.onsubmit=e=>{e.preventDefault();busy(save,async()=>{
  if(!b.name.trim()){more.open=true;more.querySelector('input').focus();throw new Error('Give the beer a name.')}
  if(!b.tap)throw new Error('Every tap has a beer. Touch a tap in the list to swap one.');
  const swapped=aim&&aim.old&&isNew&&b.tap===aim.tap;
  take(await api('beer',Object.assign({},b,{logo_picked:picked,replace:swapped?aim.old.id:undefined})));
  d.close();takeAim(null);search();toast(isNew?b.name+' is on tap '+b.tap:'Saved',false,S.undo);
  const mine=S.beers.find(x=>x.tap===b.tap);if(mine&&!mine.logo&&mine.maker)api('fill',{id:mine.id}).then(take,()=>{})})};
 if(!d.open){d.showModal();history.pushState({sheet:1},'')}
 d.scrollTop=0;document.activeElement&&document.activeElement.blur();
 if(isNew&&!b.logo&&b.maker)manual?matchLogo():loadLogos();
 if(manual)more.querySelectorAll('input')[!b.name?0:!b.maker?1:2].focus({preventScroll:true})}
/* The phone's back button closes the sheet instead of leaving the page. */
history.scrollRestoration='manual';
$('sheet').addEventListener('close',()=>{if(history.state&&history.state.sheet)history.back()});
window.addEventListener('popstate',()=>{if($('sheet').open)$('sheet').close()});

/* ---------- pictures ---------- */
function uploader(label,most,clear,done){
 const l=el('label','upload',label),i=el('input');i.type='file';i.accept='image/*';l.append(i);
 i.onchange=async()=>{const file=i.files[0];i.value='';if(!file)return;l.classList.add('wait');
  try{const r=await api('image',null,await shrink(file,most,clear));done(r.id)}catch(e){toast(e.message,true)}};return l}
async function shrink(file,most,clear){
 const url=URL.createObjectURL(file),img=new Image();
 try{img.src=url;await img.decode()}catch(e){throw new Error("That picture couldn't be opened. Try a JPG or PNG.")}finally{URL.revokeObjectURL(url)}
 const w=img.naturalWidth||most,h=img.naturalHeight||most,s=Math.min(1,most/Math.max(w,h)),c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));c.getContext('2d').drawImage(img,0,0,c.width,c.height);
 return new Promise((ok,no)=>c.toBlob(x=>x?ok(x):no(new Error("That picture couldn't be opened. Try a JPG or PNG.")),clear?'image/png':'image/jpeg',.85))}

/* ---------- look ---------- */
const SAMPLE=[['Example Pilsner','Sample Brewing','Pilsner','4.8','4.1','straw'],['Example Hazy','Sample Brewing','Hazy IPA','6.7','4.3','hazy'],['Example Amber','Sample Ales','Amber Ale','5.5','3.9','copper'],['Example Stout','Sample Ales','Oatmeal Stout','6.2','4.2','black'],['Example Sour','Placeholder Beer','Raspberry Sour','4.5','4.0','red'],['Example Cider','Placeholder Cider','Dry Cider','6.0','3.8','gold']];
let ready=false,previewNo=0,previewTimer=0;
function preview(){clearTimeout(previewTimer);previewTimer=setTimeout(async()=>{
 const mine=++previewNo;let b;try{b=await api('preview',{look})}catch(e){return}
 if(mine!==previewNo||!ready)return;
 if(!b.beers.length)b.beers=SAMPLE.map((x,i)=>({id:'s'+i,tap:S.taps[i]||'',name:x[0],maker:x[1],style:x[2],abv:x[3],ibu:'',rating:x[4],color:x[5],logo:'',prices:{p5:'$3',p8:'$5',p16:'$8',p32:'$15'}}));
 $('tv').contentWindow.postMessage(b,location.origin)},120)}
window.addEventListener('message',e=>{if(e.origin===location.origin&&e.source===$('tv').contentWindow&&e.data==='ready'){ready=true;preview()}});
const fitScreen=()=>{$('tv').style.transform='scale('+$('screen').clientWidth/1280+')'};window.addEventListener('resize',fitScreen);
function changed(){$('uselook').disabled=JSON.stringify(look)===JSON.stringify(S.look);preview()}
function choices(id,key,list,style){const box=$(id);box.textContent='';list.forEach(([v,label,face])=>{const c=btn(label,'',()=>{look[key]=v;openLook(true)});c.setAttribute('aria-pressed',look[key]===v);if(face)c.style.cssText='font-family:'+face+';font-size:24px';box.append(c)})}
function openLook(keep){
 if(!keep||!look)look=JSON.parse(JSON.stringify(S.look));
 const box=$('themes');box.textContent='';
 Object.entries(S.themes).concat([['own',{name:'My own',ground:look.ground,ink:'#fff',accent:look.accent}]]).forEach(([k,t])=>{const c=btn(t.name,'',()=>{look.theme=k;openLook(true)});
  if(k!=='own')c.style.cssText='background:'+t.ground+';color:'+t.ink+';border-color:'+t.accent;c.setAttribute('aria-pressed',look.theme===k);box.append(c)});
 $('own').hidden=look.theme!=='own';
 ['ground','accent'].forEach(k=>{$(k).value=look[k];$(k).oninput=e=>{look[k]=e.target.value;changed()}});
 choices('fonts','font',[['clean','Clean','Barlow'],['slab','Classic','Zilla'],['chalk','Handwritten','Kalam'],['poster','Poster','Anton'],['carved','Common Theory','Piedra']]);
 choices('layouts','layout',[['list','List'],['cards','Big logos']]);
 choices('fits','fit',[['pages','Bigger, turns pages'],['all','All on one screen']]);
 ['title','message'].forEach(k=>{$(k).value=look[k];$(k).oninput=e=>{look[k]=e.target.value;changed()}});
 const pics=$('pics');pics.textContent='';
 [['logo','Restaurant logo',600,true],['photo','Background photo',1920,false]].forEach(([k,label,most,clear])=>{const r=el('div','picrow');
  if(look[k]){const i=el('img');i.alt=label;i.src='/img/'+look[k];r.append(i)}
  r.append(uploader(look[k]?'Change '+label.toLowerCase():'Add '+label.toLowerCase(),most,clear,id=>{look[k]=id;openLook(true)}));
  if(look[k])r.append(btn('Remove','link',()=>{look[k]='';openLook(true)}));pics.append(r)});
 const shows=$('shows');shows.textContent='';
 [['logos','Brewery logos'],['makers','Brewery names'],['styles','Type of beer'],['abv','ABV'],['ratings','Ratings'],['prices','Prices and containers'],['taps','Tap letters and numbers'],['tags','Labels, like "$6 \'til 6"'],['ibu','IBU (bitterness)'],['bottles','Bottles and cans, on their own page']].forEach(([k,label])=>{const l=el('label','check'),i=el('input');i.type='checkbox';i.checked=look.show[k];i.onchange=()=>{look.show[k]=i.checked;changed()};l.append(i,label);shows.append(l)});
 if(!$('tv').getAttribute('src'))$('tv').src='/?preview';fitScreen();changed()}
$('uselook').onclick=e=>busy(e.target,async()=>{take(await api('look',{look}));look=null;openLook();toast('The TV has the new look')}).then(()=>{$('uselook').disabled=true});

/* ---------- setup ---------- */
const tapText=()=>{const out=[];let i=0;const kind=t=>/^\d+$/.test(t)?'n':/^[A-Z]$/.test(t)?'a':'x',val=t=>kind(t)==='n'?+t:t.charCodeAt(0);
 while(i<S.taps.length){let j=i;while(j+1<S.taps.length&&kind(S.taps[i])!=='x'&&kind(S.taps[j+1])===kind(S.taps[i])&&val(S.taps[j+1])===val(S.taps[j])+1)j++;out.push(j>i?S.taps[i]+'-'+S.taps[j]:S.taps[i]);i=j+1}return out.join(', ')};
function openSetup(){
 const base=/^(localhost|127\.|\[)/.test(location.hostname)?S.address:location.origin;
 $('tvaddress').textContent=base+'/';
 const q=qrcode(0,'M');q.addData(base+'/staff#'+pin);q.make();$('qr').innerHTML=q.createSvgTag({cellSize:4,margin:8,scalable:true});
 $('menulink').textContent=$('menulink').href=$('embed').textContent=base+'/menu';
 const g=qrcode(0,'M');g.addData(base+'/menu');g.make();$('guestqr').innerHTML=g.createSvgTag({cellSize:4,margin:8,scalable:true});
 $('keystate').textContent=(S.builtin?'The built-in beer list is on, so searches are instant. ':'The built-in beer list hasn\'t been added yet. ')+(S.lookup?'Online search is on too, for beers that aren\'t on it.':'Online search is off. It needs a Catalog.beer key.');
 $('signhow').textContent=S.hosted?'Scan with your phone camera.':'Join the restaurant Wi-Fi, then scan with your phone camera.';
 $('pinbox').hidden=S.hosted;$('savepin').textContent=S.hosted?'Make a new code':'Change the PIN';$('pinhead').textContent=S.hosted?'Staff code':'PIN';
 $('webstate').textContent=S.web?'Web lookup is on.':'Off. Turn it on to find new releases that aren\'t in the beer list. It costs about 2 cents each time someone uses it.';
 $('taplist').value=tapText()}
const paper=which=>()=>{document.body.className='print-'+which;window.print()};
$('print').onclick=paper('sign');$('printguest').onclick=paper('guest');
$('printmenu').onclick=()=>{const old=$('paper');if(old)old.remove();
 const f=el('iframe');f.id='paper';f.title='List to print';f.style.cssText='position:fixed;left:-2000px;top:0;width:900px;height:1200px;border:0';
 f.onload=async()=>{const w=f.contentWindow;for(let i=0;i<60&&!w.document.querySelector('.item,.empty');i++)await new Promise(r=>setTimeout(r,100));await w.document.fonts.ready;w.focus();w.print()};
 f.src='/menu';document.body.append(f)};
$('copyembed').onclick=async()=>{const text=$('embed').textContent;try{await navigator.clipboard.writeText(text);toast('Copied')}catch(e){getSelection().selectAllChildren($('embed'));toast('Press and hold the address to copy it')}};

/* ---------- backup ---------- */
$('backup').onclick=e=>busy(e.target,async()=>{
 const b=await api('backup'),pictures={},names=b.images;
 for(let i=0;i<names.length;i++){$('backupnote').textContent='Saving picture '+(i+1)+' of '+names.length;
  const r=await fetch('/img/'+names[i]);if(!r.ok)continue;const file=await r.blob();
  pictures[names[i]]=await new Promise(ok=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',')[1]);f.readAsDataURL(file)})}
 delete b.images;b.pictures=pictures;
 const d=new Date(),day=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'),a=el('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify(b)],{type:'application/json'}));a.download='beer-list-'+day+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 $('backupnote').textContent='Saved as '+a.download+' in this device\'s downloads.'});
$('restore').onchange=async()=>{
 const input=$('restore'),file=input.files[0],note=$('backupnote');input.value='';if(!file)return;$('restorebox').classList.add('wait');
 try{let b;try{b=JSON.parse(await file.text())}catch(e){}
  if(!b||b.tapboard!==1)throw new Error("That isn't a backup from this app.");
  const pictures=Object.entries(b.pictures||{});delete b.pictures;
  for(let i=0;i<pictures.length;i++){note.textContent='Loading picture '+(i+1)+' of '+pictures.length;
   await api('image',null,Uint8Array.from(atob(pictures[i][1]),c=>c.charCodeAt(0)))}
  take(await api('restore',b));look=null;openSetup();note.textContent='';toast('Loaded '+S.beers.length+(S.beers.length===1?' beer':' beers'),false,S.undo);fillLogos()}
 catch(e){note.textContent='';toast(e.message,true)}finally{$('restorebox').classList.remove('wait')}};
$('savekey').onclick=e=>busy(e.target,async()=>{const key=$('key').value.trim();if(!key)throw new Error('Paste the key first.');take(await api('setup',{key}));$('key').value='';openSetup();toast('Beer lookup is on')});
$('saveweb').onclick=e=>busy(e.target,async()=>{const key=$('webkey').value.trim();if(!key)throw new Error('Paste the key first.');take(await api('setup',{web_key:key}));$('webkey').value='';openSetup();toast('Web lookup is on')});
$('savebulk').onclick=e=>busy(e.target,async()=>{const r=await api('import',{text:$('bulk').value});take(r);$('bulk').value='';
 $('bulknote').textContent=r.added+(r.added===1?' beer':' beers')+' remembered. Staff can find '+(r.added===1?'it':'them')+' by typing the name.'+(r.bad.length?' Skipped: '+r.bad.join('; '):'')});
$('savetaps').onclick=e=>busy(e.target,async()=>{take(await api('setup',{taps:$('taplist').value}));openSetup();toast('Taps saved')});
$('savepin').onclick=e=>busy(e.target,async()=>{const r=await api('setup',{pin:$('newpin').value.trim()});pin=r.pin;memory.set(pin);$('newpin').value='';openSetup();toast('Changed. Print a new sign.')});

/* ---------- getting around ---------- */
function go(page){['beers','bottles','look','setup'].forEach(p=>$(p).hidden=p!==page);
 document.querySelectorAll('nav button').forEach(b=>b.dataset.page===page?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
 window.scrollTo(0,0);if(page==='look')openLook();if(page==='setup')openSetup()}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{if(aim)takeAim(null);go(b.dataset.page)});
$('aimstop').onclick=()=>{const shelf=aim&&aim.bottle;takeAim(null);if(shelf)go('bottles')};
$('q').oninput=()=>search();$('q').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('q').blur()}};
$('pinform').onsubmit=async e=>{e.preventDefault();try{await signIn($('pin').value.replace(/\D/g,''))}catch(err){$('pinnote').textContent=err.message}};
setInterval(async()=>{if(!pin||!S||document.hidden||$('sheet').open||$('beers').hidden)return;
 try{const s=await api('state');if($('sheet').open)return;if(s.page!==S.page)return location.reload();s.rev!==S.rev?take(s):S=s}catch(e){}},6000);
(async()=>{
 const scanned=location.hash.slice(1);if(scanned)history.replaceState(null,'',location.pathname);
 for(const p of [scanned,memory.get()])if(p){try{return await signIn(p)}catch(e){$('pinnote').textContent=e.message}}
 $('gate').hidden=false})();
})();
