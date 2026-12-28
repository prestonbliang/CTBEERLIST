/* Keeps the last working copy of the TV page on the TV, so it still opens if the
   internet is out when the TV is switched on. Only the TV page uses it. */
var STORE='tapboard-tv',SHELL=['/','/tv.js','/fonts.css'];
self.addEventListener('install',function(e){
 self.skipWaiting();e.waitUntil(caches.open(STORE).then(function(c){return c.addAll(SHELL).then(function(){
  return fetch('/fonts.css')}).then(function(r){return r.text()}).then(function(css){
  return c.addAll((css.match(/fonts\/[^)]+/g)||[]).map(function(f){return'/'+f}))})}))});
self.addEventListener('activate',function(e){e.waitUntil(self.clients.claim())});
function fresh(request,wait){
 return new Promise(function(done,fail){
  var timer=setTimeout(function(){fail(new Error('slow'))},wait);
  fetch(request).then(function(r){clearTimeout(timer);r.status<500?done(r):fail(new Error('down'))},function(e){clearTimeout(timer);fail(e)})})}
function save(key,r){
 if(r.ok&&!r.redirected){var copy=r.clone();caches.open(STORE).then(function(c){return c.put(key,copy)}).catch(function(){})}
 return r}
self.addEventListener('fetch',function(e){
 var url=new URL(e.request.url),path=url.pathname;
 if(e.request.method!=='GET'||url.origin!==location.origin)return;
 if(path.indexOf('/img/')===0||path.indexOf('/fonts/')===0)
  e.respondWith(caches.match(path).then(function(kept){return kept||fetch(e.request).then(function(r){return save(path,r)})}));
 else if(SHELL.indexOf(path)>=0&&!url.search)
  e.respondWith(fresh(e.request,8000).then(function(r){return save(path,r)},function(){
   return caches.match(path).then(function(kept){return kept||fetch(e.request)})}))});
/* The TV says which logos it shows. Fetch the missing ones and drop the old ones. */
self.addEventListener('message',function(e){
 if(!Array.isArray(e.data))return;
 var want=e.data.map(function(n){return'/img/'+n});
 e.waitUntil(caches.open(STORE).then(function(c){return c.keys().then(function(keys){
  var have=keys.map(function(k){return new URL(k.url).pathname});
  return Promise.all(have.filter(function(p){return p.indexOf('/img/')===0&&want.indexOf(p)<0}).map(function(p){return c.delete(p)})
   .concat(want.filter(function(p){return have.indexOf(p)<0}).map(function(p){return c.add(p).catch(function(){})})))})}))});
