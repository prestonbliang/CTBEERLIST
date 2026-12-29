/* The TV page. Written in older JavaScript on purpose: TV browsers lag behind. */
(function(){
 var FACES={clean:['Barlow','Barlow','Barlow'],slab:['Zilla','Zilla','Zilla'],chalk:['Kalam','Kalam','Kalam'],
  poster:['Anton','Anton','Barlow'],carved:['Piedra','Barlow','Barlow']}; /* heading, beer names, the rest */;
 var POLL=4000,PAGE=12000,NS='http://www.w3.org/2000/svg';
 var preview=location.search==='?preview',board=null,seen='',page=0,pages=1,version='';
 function $(id){return document.getElementById(id)}
 function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text)n.appendChild(document.createTextNode(text));return n}

 /* Until a brewery's real logo is found, its name stands in the logo's place. Older JavaScript on purpose, for TV browsers. */
 function breweryBadge(maker,name){
  var NS='http://www.w3.org/2000/svg',s=document.createElementNS(NS,'svg'),drop=/^(brewing|brewery|brewers|breweries|company|co\.?|beer|llc|inc\.?|the|and|&)$/i;
  var all=String(maker||name||'').split(/\s+/).filter(Boolean),words=all.filter(function(w){return!drop.test(w)}),lines=[],i;
  if(!words.length||words.join('').length<3)words=all;
  for(i=0;i<words.length;i++){
   if(lines.length&&(lines[lines.length-1]+words[i]).length<8)lines[lines.length-1]+=' '+words[i];else lines.push(words[i])}
  lines=lines.slice(0,3);
  var most=lines.reduce(function(n,l){return Math.max(n,l.length)},1),size=Math.min(34,200/most,78/Math.max(lines.length,1));
  s.setAttribute('viewBox','0 0 100 100');s.setAttribute('role','img');s.setAttribute('aria-label',maker||name||'');
  for(i=0;i<lines.length;i++){
   var t=document.createElementNS(NS,'text');t.setAttribute('x',50);t.setAttribute('y',50+(i-(lines.length-1)/2)*size*1.05+size*.35);
   t.setAttribute('text-anchor','middle');t.setAttribute('font-size',size);t.setAttribute('font-weight',700);t.setAttribute('fill','#14191a');
   t.setAttribute('font-family','Barlow,"Arial Narrow",Arial,sans-serif');
   if(lines[i].length*size*.44>88){t.setAttribute('textLength',88);t.setAttribute('lengthAdjust','spacingAndGlyphs')}
   t.appendChild(document.createTextNode(lines[i].toUpperCase()));s.appendChild(t)}
  return s}
 function named(m,beer){m.innerHTML='';m.className='mat named';m.appendChild(breweryBadge(beer.maker,beer.name))}

 /* Square artwork fills the coaster. White-on-clear logos get a dark coaster so they show up. */
 function suit(mat,img){
  try{
   var c=document.createElement('canvas'),g=c.getContext('2d'),i,seen=0,clear=0,light=0,r=img.naturalWidth/img.naturalHeight;
   c.width=c.height=32;g.drawImage(img,0,0,32,32);
   var d=g.getImageData(0,0,32,32).data;
   for(i=0;i<d.length;i+=4){if(d[i+3]<128)clear++;else{seen++;light+=d[i]*.3+d[i+1]*.59+d[i+2]*.11}}
   if(clear<20&&r>.8&&r<1.25)mat.className='mat full';
   else if(clear>=20&&seen&&light/seen>200)mat.className='mat dark'}catch(e){}}
 function mat(beer){
  var m=el('div','mat');
  if(!beer.logo||beer.logo==='none'){named(m,beer);return m}
  var img=new Image();img.alt='';
  img.onload=function(){suit(m,img)};img.onerror=function(){named(m,beer)};
  img.src='/img/'+beer.logo;m.appendChild(img);return m}

 /* The tap number is how guests order, so it is a solid block of color joined to the logo. */
 function tile(beer,show,tap,word){
  var n=el('div','tile'),b;
  if(tap){b=el('div',show.logos?'tap joined':'tap');if(word)b.appendChild(el('small','','Tap'));b.appendChild(document.createTextNode(tap));n.appendChild(b)}
  if(show.logos)n.appendChild(mat(beer));
  return n}

 /* The containers, drawn to one scale so a bigger pour looks bigger. */
 var CUPS={taster:'M12 40 L10.5 26 L21.5 26 L20 40 Z',tulip:'M11 40 L21 40 M16 40 L16 34 M10 20 C8 34 24 34 22 20 Z',
  goblet:'M10 40 L22 40 M16 40 L16 33 M8 14 C5 37 27 37 24 14 Z',
  pint:'M10 40 L7 10 L25 10 L22 40 Z',stein:'M5 40 L5 5 L21 5 L21 40 Z M21 13 L27 13 L27 31 L21 31 M10 12 L10 33 M16 12 L16 33'};
 function cup(shape){
  var s=document.createElementNS(NS,'svg'),x=document.createElementNS(NS,'path');s.setAttribute('viewBox','0 0 32 42');s.setAttribute('class','cup');
  x.setAttribute('d',CUPS[shape]||CUPS.pint);s.appendChild(x);return s}
 function some(list,f){for(var i=0;i<list.length;i++)if(f(list[i]))return true;return false}
 function poured(list){return board.pours.filter(function(p){return some(list,function(b){return b.prices[p.id]})})}
 /* Strong beers come in a 13 oz glass instead of a pint. When no beer has both, they share a
    column and the 13 oz prices say so, which leaves more room for the names. */
 function columns(list){
  var has=function(id){return some(list,function(b){return b.prices[id]})};
  if(!has('p13')||!has('p16')||some(list,function(b){return b.prices.p13&&b.prices.p16}))return poured(list);
  return poured(list).filter(function(p){return p.id!=='p13'})}
 function price(beer,p,list){
  var n=el('div','cost'),own=beer.prices[p.id],small=p.id==='p16'&&!own&&beer.prices.p13&&!some(list,function(q){return q.id==='p13'});
  n.appendChild(el('span','',own||(small?beer.prices.p13:'')));if(small)n.appendChild(el('small','','13 oz'));
  return n}

 /* How many columns and rows, and how many beers on each page. */
 function plan(n,cards,all){
  var tall=window.innerHeight>window.innerWidth,most=cards?(all?40:tall?12:12):(all?60:tall?16:20);
  var turns=Math.ceil(n/most),per=Math.ceil(n/turns),cols;
  if(cards){cols=tall?(per<=8?2:3):per<=3?3:per<=8?4:per<=12?Math.ceil(per/2)>5?4:5:per<=15?5:per<=24?6:per<=35?7:8;
   if(tall&&per>15)cols=4}
  else cols=tall?(per>20?2:1):per<=5?1:per<=22?2:3;
  var rows=Math.max(Math.ceil(per/cols),cards?1:tall?6:cols===1?4:3);
  return{cols:cols,rows:rows,per:per,pages:turns}}
 function shrink(n,floor){
  var size=parseFloat(getComputedStyle(n).fontSize),low=size*floor;
  while(size>low&&(n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+2)){size-=1;n.style.fontSize=size+'px'}}
 /* Happy hour beers carry a label such as "$6 'til 6". They are the only ones in orange. */
 function happy(t){return /'?til\b|happy/i.test(t.tag||'')?' happy':''}
 function facts(t,show){
  var s=el('div','sub'),bits=[];
  if(show.tags&&t.tag)bits.push(el('span',happy(t)?'tag til':'tag',t.tag));
  if(show.tags&&t.nitro)bits.push(el('span','tag nitro','Nitro'));
  if(show.styles&&t.style)bits.push(el('span','',show.tags&&t.nitro?t.style.replace(/^nitro\s+(?=\S)/i,''):t.style));
  if(show.abv&&t.abv)bits.push(el('b','',t.abv+'%'));
  if(show.ibu&&t.ibu)bits.push(el('span','',t.ibu+' IBU'));
  if(show.ratings&&t.rating){var star=el('span','star','\u2605');star.appendChild(el('b','',t.rating));bits.push(star)}
  for(var i=0;i<bits.length;i++){if(i)s.appendChild(document.createTextNode('\u2002'));s.appendChild(bits[i])}
  return s}
 function draw(){
  if(!board)return;
  var L=board.look,show=L.show,P=board.palette,root=document.documentElement.style,cards=L.layout==='cards',k,i,c,t,line;
  for(k in P)root.setProperty('--'+k,P[k]);
  var F=FACES[L.font]||FACES.clean;root.setProperty('--title',F[0]);root.setProperty('--head',F[1]);root.setProperty('--body',F[2]);
  document.body.className=L.font;
  $('photo').style.backgroundImage=L.photo?'url(/img/'+L.photo+')':'none';
  $('shade').style.display=L.photo?'block':'none';
  $('mark').style.display=L.logo?'block':'none';if(L.logo)$('mark').src='/img/'+L.logo;
  document.title=L.title||'On draft';
  var list=board.beers,box=$('main'),shelf=stacked(board.bottles||[]);box.innerHTML='';foot();
  $('title').textContent=L.title;
  if(!list.length&&!shelf.length){
   $('msg').textContent=L.message;pages=1;var none=el('div','','Nothing on tap yet.');none.id='none';
   none.appendChild(el('br'));none.appendChild(document.createTextNode('Add beers at '));
   none.appendChild(el('b','',location.host+'/staff'));box.appendChild(none);return}
  var G=plan(list.length,cards,L.fit==='all'),per=G.per,cols=G.cols,rows=G.rows,pours=!show.prices?[]:cards?poured(list):columns(list),first=list.length?G.pages:0;
  pages=first+shelf.length;if(page>=pages)page=0;
  $('msg').textContent=L.message;
  if(pages>1){if(L.message)$('msg').appendChild(el('br'));$('msg').appendChild(document.createTextNode('Page '+(page+1)+' of '+pages))}
  var shown=list.slice(page*per,page*per+per),W=box.clientWidth,H=box.clientHeight,wrap;
  if(page>=first){$('title').textContent='Bottles and cans';wrap=drawShelf(shelf[page-first],W,H,show,root);box.appendChild(wrap);settle(box);return}
  if(cards){
   var w=Math.floor(W/cols),h=Math.floor(H/rows);
   root.setProperty('--u',Math.min(h*.33,w*.235,window.innerHeight*.17)+'px');
   wrap=el('div','cards');
   for(i=0;i<shown.length;i++){
    t=shown[i];var card=el('div','card'+happy(t));card.style.width=w+'px';card.style.height=h+'px';
    var head=el('div','head'),about=el('div','what');if(show.logos||show.taps)head.appendChild(tile(t,show,show.taps&&t.tap,true));
    line=el('div','name',t.name);about.appendChild(line);
    if(show.makers&&t.maker)about.appendChild(el('div','sub',t.maker));
    about.appendChild(facts(t,show));head.appendChild(about);card.appendChild(head);
    var set=el('div','set');
    pours.forEach(function(p){if(t.prices[p.id]){var one=el('div','one');one.appendChild(cup(p.shape));one.appendChild(el('b','',t.prices[p.id]));one.appendChild(el('span','',p.label.replace(' stein','')));set.appendChild(one)}});
    card.appendChild(set);wrap.appendChild(card)}
  }else{
   var gap=window.innerWidth*(cols>2?.024:.034),cw=(W-gap*(cols-1))/cols,hh=pours.length?Math.min(window.innerHeight*.09,H/(rows+1)):0;
   var rh=Math.floor((H-hh)/rows),u=Math.min(rh,cw/(3.8+pours.length*.8),window.innerHeight*.15);
   root.setProperty('--u',u+'px');root.setProperty('--hh',hh+'px');wrap=el('div','list');
   for(c=0;c<cols;c++){
    if(c*rows>=shown.length&&c)break;
    var col=el('div','col');col.style.width=cw+'px';if(c)col.style.marginLeft=gap+'px';
    if(hh){var top=el('div','sizes');pours.forEach(function(p){var z=el('div','cost');z.appendChild(cup(p.shape));z.appendChild(el('span','',p.label));top.appendChild(z)});col.appendChild(top)}
    for(i=c*rows;i<Math.min((c+1)*rows,shown.length);i++){
     t=shown[i];var row=el('div','row'+happy(t)),what=el('div','what');row.style.height=rh+'px';
     if(show.logos||show.taps)row.appendChild(tile(t,show,show.taps&&t.tap));
     what.appendChild(el('div',rh>u*1.35?'name two':'name',t.name));
     if(show.makers&&t.maker)what.appendChild(el('div','sub',t.maker));
     what.appendChild(facts(t,show));row.appendChild(what);
     pours.forEach(function(p){row.appendChild(price(t,p,pours))});
     col.appendChild(row)}
    wrap.appendChild(col)}}
  box.appendChild(wrap);settle(box)}
 function settle(box){
  var i,names=box.querySelectorAll('.name');for(i=0;i<names.length;i++)shrink(names[i],.66);
  names=box.querySelectorAll('.tap');for(i=0;i<names.length;i++)shrink(names[i],.5);
  names=box.querySelectorAll('.cost span');for(i=0;i<names.length;i++)shrink(names[i],.7);
  names=box.querySelectorAll('.sub');for(i=0;i<names.length;i++)shrink(names[i],.8)}

 /* Bottles and cans: a page holds two columns of lines, and a heading never sits alone at the bottom. */
 var LINES=9;
 function stacked(list){
  var lines=[],last=null,out=[],i;
  for(i=0;i<list.length;i++){
   if(list[i].section!==last){if(lines.length%LINES===LINES-1)lines.push(null);lines.push({head:list[i].section});last=list[i].section}
   lines.push(list[i])}
  for(i=0;i<lines.length;i+=LINES*2)out.push(lines.slice(i,i+LINES*2));
  return out}
 function drawShelf(lines,W,H,show,root){
  var cols=lines.length>LINES?2:1,gap=window.innerWidth*.034,cw=cols>1?(W-gap)/2:Math.min(W,H*1.35),rh=Math.floor(H/LINES),u=Math.min(rh,cw/6.4),wrap=el('div','list'),c,i;
  root.setProperty('--u',u+'px');
  for(c=0;c<cols;c++){
   var col=el('div','col');col.style.width=cw+'px';if(c)col.style.marginLeft=gap+'px';
   for(i=c*LINES;i<Math.min((c+1)*LINES,lines.length);i++){
    var t=lines[i],row=el('div',t&&t.head?'row part':'row'),what=el('div','what');row.style.height=rh+'px';
    if(t&&t.head)row.appendChild(el('div','name',t.head));
    else if(t){
     if(show.logos)row.appendChild(tile(t,show));
     what.appendChild(el('div','name',t.name));if(show.makers&&t.maker)what.appendChild(el('div','sub',t.maker));
     what.appendChild(facts(t,show));row.appendChild(what);row.appendChild(el('div','size',t.size));
     if(show.prices){var z=el('div','cost');z.appendChild(el('span','',t.price));row.appendChild(z)}}
    col.appendChild(row)}
   wrap.appendChild(col)}
  return wrap}
 /* If the internet has been out for a few minutes, say so quietly, for the staff. */
 var good=Date.now(),since='';
 function foot(){
  $('credit').textContent=since?'No internet. This list is from '+since+'.':board&&board.credit?'Beer details from Catalog.beer, CC BY 4.0':''}
 function clock(ms){var d=new Date(ms),h=d.getHours(),m=d.getMinutes();return(h%12||12)+':'+(m<10?'0':'')+m+(h<12?' am':' pm')}

 function take(raw){
  if(raw===seen)return;
  var next=JSON.parse(raw);
  if(version&&next.page!==version){location.reload();return}
  version=next.page;seen=raw;board=next;draw();keep();
  try{localStorage.setItem('tapboard',raw)}catch(e){}}
 function poll(){
  var x=new XMLHttpRequest();x.open('GET','/api/board?have='+(version&&board?board.rev+'-'+version:'')+'&t='+Date.now());x.timeout=5000;
  x.onload=function(){
   if(x.status!==200&&x.status!==204)return;
   good=Date.now();if(since){since='';foot()}
   if(x.status===200){try{take(x.responseText)}catch(e){}}
   /* A fresh start each night, before opening, while the internet is known to work. */
   if(new Date().getHours()===5&&good-born>7200000)location.reload()};
  x.onloadend=function(){
   if(board&&!since&&Date.now()-good>180000){since=clock(good);foot()}
   setTimeout(poll,board&&board.poll?board.poll*1000:POLL)};x.send()}

 /* Lets the page itself open without internet, and stops the screen from dozing off.
    TVs too old for either simply skip them. */
 var born=Date.now(),names='';
 function keep(){
  if(!('serviceWorker' in navigator)||!navigator.serviceWorker.controller)return;
  var used=[];if(board.look.logo)used.push(board.look.logo);if(board.look.photo)used.push(board.look.photo);
  board.beers.concat(board.bottles||[]).forEach(function(b){if(b.logo&&b.logo!=='none'&&used.indexOf(b.logo)<0)used.push(b.logo)});
  if(names!==(names=used.join()))navigator.serviceWorker.controller.postMessage(used)}
 function stayAwake(){
  if(navigator.wakeLock&&!document.hidden)navigator.wakeLock.request('screen').then(null,function(){})}
 if(preview){
  window.addEventListener('message',function(e){if(e.origin===location.origin&&e.source===parent){board=e.data;draw()}});
  parent.postMessage('ready',location.origin);
 }else{
  /* Show the last list straight away, so a restart or dropped Wi-Fi never blanks the TV. */
  try{var old=localStorage.getItem('tapboard');if(old){board=JSON.parse(old);draw()}}catch(e){}
  poll();stayAwake();document.addEventListener('visibilitychange',stayAwake);
  if('serviceWorker' in navigator){
   navigator.serviceWorker.addEventListener('controllerchange',function(){names='';if(board)keep()});
   navigator.serviceWorker.register('/sw.js').then(null,function(){})}
  setInterval(function(){if(pages>1){page=(page+1)%pages;draw()}},PAGE);
  /* Move a few pixels each minute to go easy on screens that burn in. */
  var step=0;setInterval(function(){step=(step+1)%8;var a=step*Math.PI/4;
   $('wrap').style.transform='translate('+Math.round(Math.cos(a)*6)+'px,'+Math.round(Math.sin(a)*6)+'px)'},60000)}
 window.addEventListener('resize',draw);
 if(document.fonts&&document.fonts.addEventListener)document.fonts.addEventListener('loadingdone',draw);
})();
