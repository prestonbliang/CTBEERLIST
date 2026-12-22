/* The TV page. Written in older JavaScript on purpose: TV browsers lag behind. */
(function(){
 var FILL={straw:'#f3dd7c',gold:'#eebb3c',hazy:'#f2a93b',amber:'#d9822b',copper:'#b9562a',red:'#c23a4b',brown:'#7a4526',black:'#1d1210'};
 var FACES={clean:['Barlow','Barlow'],slab:['Zilla','Zilla'],chalk:['Kalam','Kalam'],poster:['Anton','Barlow']};
 var POLL=4000,PAGE=12000,NS='http://www.w3.org/2000/svg';
 var preview=location.search==='?preview',board=null,seen='',page=0,pages=1,version='';
 function $(id){return document.getElementById(id)}
 function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text)n.appendChild(document.createTextNode(text));return n}

 function glass(color){
  var s=document.createElementNS(NS,'svg');s.setAttribute('viewBox','-13 0 62 62');
  function p(d,f,w){var x=document.createElementNS(NS,'path');x.setAttribute('d',d);x.setAttribute('fill',f);
   if(w){x.setAttribute('stroke','#f6f1e4');x.setAttribute('stroke-width',w);x.setAttribute('stroke-linejoin','round')}s.appendChild(x)}
  p('M4 16 L32 16 L28 58 L8 58 Z',FILL[color]||FILL.gold);
  p('M3 5 L33 5 L32 17 L4 17 Z','#f6f1e4');p('M3 4 L33 4 L28 59 L8 59 Z','none',2.5);
  return s}
 function pour(mat,color){mat.innerHTML='';mat.className='mat beer';mat.appendChild(glass(color))}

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
  if(!beer.logo||beer.logo==='none'){pour(m,beer.color);return m}
  var img=new Image();img.alt='';
  img.onload=function(){suit(m,img)};img.onerror=function(){pour(m,beer.color)};
  img.src='/img/'+beer.logo;m.appendChild(img);return m}

 /* The four containers, drawn to one scale so a bigger pour looks bigger. */
 var CUPS={taster:'M12 40 L10.5 26 L21.5 26 L20 40 Z',tulip:'M11 40 L21 40 M16 40 L16 34 M10 20 C8 34 24 34 22 20 Z',
  pint:'M10 40 L7 10 L25 10 L22 40 Z',stein:'M5 40 L5 5 L21 5 L21 40 Z M21 13 L27 13 L27 31 L21 31 M10 12 L10 33 M16 12 L16 33'};
 function cup(shape){
  var s=document.createElementNS(NS,'svg'),x=document.createElementNS(NS,'path');s.setAttribute('viewBox','0 0 32 42');s.setAttribute('class','cup');
  x.setAttribute('d',CUPS[shape]||CUPS.pint);s.appendChild(x);return s}
 function poured(list){return board.pours.filter(function(p){return list.some(function(b){return b.prices[p.id]})})}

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
 function facts(t,show){
  var s=el('div','sub'),bits=[];
  if(show.styles&&t.style)bits.push(el('span','',t.style));
  if(show.abv&&t.abv)bits.push(el('b','',t.abv+'%'));
  if(show.ibu&&t.ibu)bits.push(el('span','',t.ibu+' IBU'));
  if(show.ratings&&t.rating){var star=el('span','star','\u2605');star.appendChild(el('b','',t.rating));bits.push(star)}
  for(var i=0;i<bits.length;i++){if(i)s.appendChild(document.createTextNode('\u2002'));s.appendChild(bits[i])}
  return s}
 function draw(){
  if(!board)return;
  var L=board.look,show=L.show,P=board.palette,root=document.documentElement.style,cards=L.layout==='cards',k,i,c,t,line;
  for(k in P)root.setProperty('--'+k,P[k]);
  root.setProperty('--head',FACES[L.font][0]);root.setProperty('--body',FACES[L.font][1]);
  $('photo').style.backgroundImage=L.photo?'url(/img/'+L.photo+')':'none';
  $('shade').style.display=L.photo?'block':'none';
  $('mark').style.display=L.logo?'block':'none';if(L.logo)$('mark').src='/img/'+L.logo;
  $('title').textContent=L.title;document.title=L.title||'On draft';
  var list=board.beers,box=$('main');box.innerHTML='';
  $('credit').textContent=board.credit?'Beer details from Catalog.beer, CC BY 4.0':'';
  if(!list.length){
   $('msg').textContent=L.message;pages=1;var none=el('div','','Nothing on tap yet.');none.id='none';
   none.appendChild(el('br'));none.appendChild(document.createTextNode('Add beers at '));
   none.appendChild(el('b','',location.host+'/staff'));box.appendChild(none);return}
  var G=plan(list.length,cards,L.fit==='all'),per=G.per,cols=G.cols,rows=G.rows,pours=show.prices?poured(list):[];
  pages=G.pages;if(page>=pages)page=0;
  $('msg').textContent=L.message;
  if(pages>1){if(L.message)$('msg').appendChild(el('br'));$('msg').appendChild(document.createTextNode('Page '+(page+1)+' of '+pages))}
  var shown=list.slice(page*per,page*per+per),W=box.clientWidth,H=box.clientHeight,wrap;
  if(cards){
   var w=Math.floor(W/cols),h=Math.floor(H/rows);
   root.setProperty('--u',Math.min(h*.33,w*.235,window.innerHeight*.17)+'px');
   wrap=el('div','cards');
   for(i=0;i<shown.length;i++){
    t=shown[i];var card=el('div','card');card.style.width=w+'px';card.style.height=h+'px';
    var head=el('div','head'),about=el('div','what');if(show.logos)head.appendChild(mat(t));
    line=el('div','name');if(show.taps)line.appendChild(el('span','tap',t.tap+'\u2002'));
    line.appendChild(document.createTextNode(t.name));about.appendChild(line);
    if(show.makers&&t.maker)about.appendChild(el('div','sub',t.maker));
    about.appendChild(facts(t,show));head.appendChild(about);card.appendChild(head);
    var set=el('div','set');
    pours.forEach(function(p){if(t.prices[p.id]){var one=el('div','one');one.appendChild(cup(p.shape));one.appendChild(el('b','',t.prices[p.id]));one.appendChild(el('span','',p.label.replace(' stein','')));set.appendChild(one)}});
    card.appendChild(set);wrap.appendChild(card)}
  }else{
   var gap=window.innerWidth*(cols>2?.024:.034),cw=(W-gap*(cols-1))/cols,hh=pours.length?Math.min(window.innerHeight*.09,H/(rows+1)):0;
   var rh=Math.floor((H-hh)/rows),u=Math.min(rh,cw/(3.6+pours.length*.8),window.innerHeight*.15);
   root.setProperty('--u',u+'px');root.setProperty('--hh',hh+'px');wrap=el('div','list');
   for(c=0;c<cols;c++){
    if(c*rows>=shown.length&&c)break;
    var col=el('div','col');col.style.width=cw+'px';if(c)col.style.marginLeft=gap+'px';
    if(hh){var top=el('div','sizes');pours.forEach(function(p){var z=el('div','cost');z.appendChild(cup(p.shape));z.appendChild(el('span','',p.label));top.appendChild(z)});col.appendChild(top)}
    for(i=c*rows;i<Math.min((c+1)*rows,shown.length);i++){
     t=shown[i];var row=el('div','row'),what=el('div','what');row.style.height=rh+'px';
     if(show.taps)row.appendChild(el('div','tap',t.tap));
     if(show.logos)row.appendChild(mat(t));
     what.appendChild(el('div',rh>u*1.35?'name two':'name',t.name));
     if(show.makers&&t.maker)what.appendChild(el('div','sub',t.maker));
     what.appendChild(facts(t,show));row.appendChild(what);
     pours.forEach(function(p){row.appendChild(el('div','cost',t.prices[p.id]))});
     col.appendChild(row)}
    wrap.appendChild(col)}}
  box.appendChild(wrap);
  var names=box.querySelectorAll('.name');for(i=0;i<names.length;i++)shrink(names[i],.66);
  names=box.querySelectorAll('.row .cost');for(i=0;i<names.length;i++)shrink(names[i],.7);
  names=box.querySelectorAll('.sub');for(i=0;i<names.length;i++)shrink(names[i],.8)}

 function take(raw){
  if(raw===seen)return;
  var next=JSON.parse(raw);
  if(version&&next.page!==version){location.reload();return}
  version=next.page;seen=raw;board=next;draw();
  try{localStorage.setItem('tapboard',raw)}catch(e){}}
 function poll(){
  var x=new XMLHttpRequest();x.open('GET','/api/board?have='+(version&&board?board.rev+'-'+version:'')+'&t='+Date.now());x.timeout=5000;
  x.onload=function(){if(x.status===200){try{take(x.responseText)}catch(e){}}};
  x.onloadend=function(){setTimeout(poll,board&&board.poll?board.poll*1000:POLL)};x.send()}

 if(preview){
  window.addEventListener('message',function(e){if(e.origin===location.origin&&e.source===parent){board=e.data;draw()}});
  parent.postMessage('ready',location.origin);
 }else{
  /* Show the last list straight away, so a restart or dropped Wi-Fi never blanks the TV. */
  try{var old=localStorage.getItem('tapboard');if(old){board=JSON.parse(old);draw()}}catch(e){}
  poll();
  setInterval(function(){if(pages>1){page=(page+1)%pages;draw()}},PAGE);
  /* Move a few pixels each minute to go easy on screens that burn in. */
  var step=0;setInterval(function(){step=(step+1)%8;var a=step*Math.PI/4;
   $('wrap').style.transform='translate('+Math.round(Math.cos(a)*6)+'px,'+Math.round(Math.sin(a)*6)+'px)'},60000)}
 window.addEventListener('resize',draw);
 if(document.fonts&&document.fonts.addEventListener)document.fonts.addEventListener('loadingdone',draw);
})();
