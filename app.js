/* NEXA – website controller. Protocol: text lines "CMD|arg|arg\n" written to one BLE characteristic. */
const SVC='6e6e0001-b5a3-f393-e0a9-e50e24dcca9e',CHR='6e6e0002-b5a3-f393-e0a9-e50e24dcca9e';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const DEF={xp:0,sessions:0,seeds:0,flowers:0,boxes:0,visits:0,last:null,notes:[],rem:[],hist:[],moods:[],days:{},
 unlocked:['pink'],wall:'pink',night:false,cfg:{f:25,s:5,l:15},streak:0,lastDay:null,done:0};
let S={...DEF,...JSON.parse(localStorage.getItem('nexa')||'{}')};
const save=()=>localStorage.setItem('nexa',JSON.stringify(S));
const day=(d=new Date())=>d.toISOString().slice(0,10);
const lvl=()=>Math.floor(S.xp/100)+1;
const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const OLED={happy:'happy',sad:'sad',excited:'excited',sleepy:'sleepy',surprised:'surprised',love:'love',focused:'focused',dancing:'dancing',sleeping:'sleeping',
 idle:'happy',thinking:'surprised',working:'focused',celebrating:'excited',confused:'surprised',waiting:'sleepy',eating:'happy',playing:'excited',comfort:'sad'};
function toast(t){const e=$('#toast');e.textContent=t;e.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove('on'),2500)}

/* ---------- BLE ---------- */
let dev=null,ch=null,q=Promise.resolve(),manual=false;
function send(s){if(!ch)return;q=q.then(async()=>{const b=new TextEncoder().encode(s+'\n');for(let i=0;i<b.length;i+=20)await ch.writeValueWithoutResponse(b.slice(i,i+20))}).catch(()=>{})}
function status(on){$('#st').classList.toggle('on',on);$('#sst').textContent=on?'connected':'disconnected'}
async function link(){const srv=await dev.gatt.connect();ch=await(await srv.getPrimaryService(SVC)).getCharacteristic(CHR);status(true);setPet(cur,0);send('C|'+new Date().toTimeString().slice(0,8))}
async function connect(){
 if(!navigator.bluetooth)return toast('Web Bluetooth needs Android Chrome over HTTPS');
 try{manual=false;dev=await navigator.bluetooth.requestDevice({filters:[{services:[SVC]}]});
  dev.addEventListener('gattserverdisconnected',()=>{ch=null;status(false);if(!manual)setTimeout(()=>link().catch(()=>{}),2000)});
  await link();toast('Connected 💕')}catch(e){toast('Connect failed: '+e.message)}}
$('#con').onclick=connect;$('#dis').onclick=()=>{manual=true;dev&&dev.gatt.connected&&dev.gatt.disconnect()};

/* ---------- Pet ---------- */
let cur='happy',hold=0;
function setPet(e,s=1){cur=e;const p=$('#pet');p.src=`sprites/${e}.png`;p.className=e;if(s)send('E|'+(OLED[e]||'happy'))}
function say(t,oled=true){$('#bubble').textContent=t;if(oled)send('S|'+t)}
function addXP(n){const l=lvl();S.xp+=n;if(lvl()>l){S.boxes++;toast(`Level ${lvl()}! 🎉 +1 mystery box`);setPet('celebrating')}save();render()}
$('#pet').onclick=$('#petbtn').onclick=()=>{setPet('love');say('Hehe, that tickles!',false);setTimeout(()=>setPet('happy'),2500)};
$('#clkbtn').onclick=()=>send('D|CLOCK');
const MOODS={happy:['happy','Yay! Your happiness makes me bounce!'],sad:['comfort','I am here with you. Soft hugs. 🧸'],tired:['sleepy','Rest is productive too. Maybe a nap?'],
 stressed:['sad','Deep breath in… out. One small step at a time.'],excited:['excited','Woohoo! Let us do something amazing!'],focused:['focused','Locked in! I will be quiet and cheer silently.']};
$('#moods').innerHTML=Object.keys(MOODS).map(m=>`<button data-m="${m}">${m}</button>`).join('');
$('#moods').onclick=e=>{const m=e.target.dataset.m;if(!m)return;setPet(MOODS[m][0]);say(MOODS[m][1]);S.moods.unshift({m,t:Date.now()});S.moods=S.moods.slice(0,50);save();render()};

/* ---------- Nav ---------- */
const PAGES=['home','focus','notes','weather','alerts','garden','room','rewards','memories','settings'];
const PE={home:'happy',focus:'focused',notes:'thinking',weather:'idle',alerts:'surprised',garden:'garden',room:'sleepy',rewards:'celebrating',memories:'love',settings:'idle'};
$('nav').innerHTML=PAGES.map(p=>`<button data-p="${p}">${p}</button>`).join('');
$('nav').onclick=e=>{const p=e.target.dataset.p;if(!p)return;$$('.pg').forEach(x=>x.classList.toggle('on',x.id===p));
 if(p==='home'||p==='notes'||p==='focus')setPet(PE[p]);if(p==='home')send('D|PET');if(p==='focus'&&T.run)send('D|POMO');render()};
document.addEventListener('visibilitychange',()=>{if(document.hidden){setPet('sleepy');send('D|SLEEP')}else{setPet('happy');send('D|PET')}});

/* ---------- Clock & Weather ---------- */
setInterval(()=>{const n=new Date();$('#clk').textContent=n.toTimeString().slice(0,5);send('C|'+n.toTimeString().slice(0,8))},1000);
const WC=c=>c<3?['sun','Clear/Partly sunny ☀️']:c<51?['cloud','Cloudy ☁️']:['rain','Rainy 🌧️'];
async function weather(){$('#wx').textContent='Loading…';
 try{const pos=await new Promise((r,j)=>navigator.geolocation.getCurrentPosition(r,j,{timeout:8000}));
  const r=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${pos.coords.latitude}&longitude=${pos.coords.longitude}&current=temperature_2m,weather_code`);
  if(!r.ok)throw Error('API '+r.status);const c=(await r.json()).current,[k,l]=WC(c.weather_code),t=Math.round(c.temperature_2m);
  $('#wx').textContent=`${t}°C ${l}`;send(`W|${t}|${k}`);setPet('weather')}
 catch(e){$('#wx').textContent='Could not load weather ('+e.message+')'}}
$('#wbtn').onclick=weather;

/* ---------- Pomodoro ---------- */
const T={m:'f',left:25*60,run:false,end:0,shown:''};
const dur=()=>S.cfg[T.m]*60;
function showT(){const s=`${String(Math.floor(T.left/60)).padStart(2,'0')}:${String(T.left%60).padStart(2,'0')}`;$('#tm').textContent=s;if(T.run&&s!==T.shown){T.shown=s;send('P|'+s)}}
$('#modes').onclick=e=>{if(!e.target.dataset.m)return;T.m=e.target.dataset.m;T.run=false;T.left=dur();$('#go').textContent='Start';showT()};
$('#go').onclick=()=>{if(T.run){T.run=false;T.left=Math.max(0,Math.round((T.end-Date.now())/1000));$('#go').textContent='Resume'}
 else{T.run=true;T.end=Date.now()+T.left*1000;$('#go').textContent='Pause';setPet(T.m==='f'?'focused':'sleepy');send('D|POMO')}showT()};
$('#rs').onclick=()=>{T.run=false;T.left=dur();$('#go').textContent='Start';showT();send('D|PET')};
$('#cset').onclick=()=>{const v=['cf','cs','cl'].map(i=>+$('#'+i).value);if(v.some(x=>!(x>=1&&x<=120)))return toast('Use 1–120 minutes');
 [S.cfg.f,S.cfg.s,S.cfg.l]=v;save();T.run=false;T.left=dur();showT();toast('Saved')};
setInterval(()=>{if(!T.run)return;T.left=Math.max(0,Math.round((T.end-Date.now())/1000));showT();if(!T.left)finish()},500);
function finish(){T.run=false;$('#go').textContent='Start';
 if(T.m==='f'){S.sessions++;S.seeds++;const d=S.days[day()]=S.days[day()]||{p:0,t:0};d.p++;
  const y=day(new Date(Date.now()-864e5));S.streak=S.lastDay===day()?S.streak:S.lastDay===y?S.streak+1:1;S.lastDay=day();
  if(S.seeds%3===0){S.flowers++;send('G');say('A flower bloomed! 🌸',false)}
  if(S.sessions%5===0){S.boxes++;toast('Mystery box earned 🎁')}addXP(30);T.m='s'}else T.m='f';
 setPet('excited');notify('Timer finished!');T.left=dur();showT();save();render()}

/* ---------- Notes ---------- */
let editing=null;
$('#nadd').onclick=()=>{const t=$('#nt').value.trim();if(!t)return toast('Write something first');
 if(editing){const n=S.notes.find(n=>n.id===editing);n.t=t;n.at=Date.now();editing=null;$('#nadd').textContent='Save note'}else S.notes.unshift({id:Date.now(),t,at:Date.now()});
 $('#nt').value='';save();render()};
$('#nl').onclick=e=>{const id=+e.target.dataset.id,a=e.target.dataset.a;if(!a)return;const n=S.notes.find(n=>n.id===id);
 if(a==='del')S.notes=S.notes.filter(n=>n.id!==id);if(a==='edit'){$('#nt').value=n.t;editing=id;$('#nadd').textContent='Update note'}
 if(a==='oled'){send('T|'+n.t.replace(/\n/g,' '));toast('Sent to OLED')}save();render()};

/* ---------- Notifications & reminders ---------- */
$('#perm').onclick=async()=>{if(!('Notification' in window))return toast('Not supported');toast('Permission: '+await Notification.requestPermission())};
function notify(t){toast(t);S.hist.unshift({t,at:Date.now()});S.hist=S.hist.slice(0,40);save();setPet('surprised');send('N|'+t);
 if('Notification' in window&&Notification.permission==='granted')try{new Notification('NEXA',{body:t})}catch(e){}
 setTimeout(()=>setPet('happy'),4000);render()}
$('#radd').onclick=()=>{const t=$('#rt').value.trim(),w=new Date($('#rw').value).getTime();if(!t||isNaN(w))return toast('Add text and a date/time');
 S.rem.push({id:Date.now(),t,w,d:0});$('#rt').value='';save();render()};
$('#rl').onclick=e=>{const id=+e.target.dataset.id;if(!id)return;S.rem=S.rem.filter(r=>r.id!==id);save();render()};
setInterval(()=>{S.rem.forEach(r=>{if(!r.d&&r.w<=Date.now()){r.d=1;const d=S.days[day()]=S.days[day()]||{p:0,t:0};d.t++;notify('⏰ '+r.t);addXP(10)}})},10000);

/* ---------- Rewards & room ---------- */
const POOL=[['wall:mint','Mint wallpaper'],['wall:lavender','Lavender wallpaper'],['wall:stars','Starry wallpaper'],['acc:bow','Pink bow glow'],['anim:dance','Special dance'],['seed:rare','Rare golden seed']];
const WALL={pink:'#ffe3f0',mint:'#d9fff0',lavender:'#e8defc',stars:'linear-gradient(#2b2150,#5b3f8f)'};
$('#open').onclick=()=>{if(S.boxes<1)return toast('Earn boxes: level up or finish 5 sessions');S.boxes--;$('#box').classList.add('shake');send('R');
 setTimeout(()=>{$('#box').classList.remove('shake');const left=POOL.filter(p=>!S.unlocked.includes(p[0]));let msg;
  if(left.length){const p=left[Math.floor(Math.random()*left.length)];S.unlocked.push(p[0]);msg='Unlocked: '+p[1]}else{S.xp+=50;msg='+50 XP bonus!'}
  $('#rtxt').textContent=msg;setPet('celebrating');say(msg,false);save();render()},900)};
$('#walls').onclick=e=>{if(e.target.dataset.w){S.wall=e.target.dataset.w;save();render()}};
$('#dn').onclick=()=>{S.night=!S.night;save();render();if(S.night){setPet('sleeping');send('Z')}else setPet('happy')};

/* ---------- Render ---------- */
const fmt=t=>new Date(t).toLocaleString([],{dateStyle:'short',timeStyle:'short'});
function render(){const L=lvl(),p=S.xp%100;
 $('#lv').textContent=`Level ${L}${L>=5?' 👑':L>=3?' 🎀':''} · ${S.xp} XP`;$('#xpb').style.width=p+'%';
 $('#fstat').textContent=`Sessions: ${S.sessions} · Seeds: ${S.seeds} · Streak: ${S.streak} day(s)`;
 ['f','s','l'].forEach((k,i)=>$('#c'+k).value=S.cfg[k]);
 $('#nl').innerHTML=S.notes.map(n=>`<div class="card"><span>${esc(n.t)}<br><small>${fmt(n.at)}</small></span><span><button data-a="oled" data-id="${n.id}">OLED</button><button data-a="edit" data-id="${n.id}">✏️</button><button data-a="del" data-id="${n.id}">🗑</button></span></div>`).join('')||'<p class="s">No notes yet.</p>';
 $('#rl').innerHTML=S.rem.map(r=>`<div class="card"><span>${esc(r.t)}<br><small>${fmt(r.w)}${r.d?' ✓':''}</small></span><button data-id="${r.id}">✕</button></div>`).join('')||'<p class="s">No reminders.</p>';
 $('#hl').innerHTML=S.hist.map(h=>`<div class="card">${esc(h.t)}<small>${fmt(h.at)}</small></div>`).join('')||'<p class="s">Empty.</p>';
 const seeds=S.seeds%3,sp=Math.floor(S.sessions/5);
 $('#gd').innerHTML='🌱'.repeat(seeds)+'<br>'+Array(S.flowers).fill('<span class="bloom">🌸</span>').join('')+Array(sp).fill('<span class="bloom">🌺</span>').join('')+(S.streak>=3?'<span class="bloom">🌹</span>':'')+(S.unlocked.includes('seed:rare')?'<span class="bloom">🌻</span>':'')+`<p class="s">Seeds ${S.seeds} · 3 sessions = flower · 5 = special · 3-day streak = rare rose</p>`;
 $('#rm').style.setProperty('--w',WALL[S.wall]);$('#rm').classList.toggle('night',S.night);
 $('#walls').innerHTML=S.unlocked.filter(u=>u==='pink'||u.startsWith('wall:')).map(u=>{const w=u.replace('wall:','');return`<button data-w="${w}">${w}</button>`}).join('');
 $('#box').textContent=S.boxes?'🎁':'📦';$('#open').textContent=`Open mystery box (${S.boxes})`;
 $('#ach').innerHTML='<h3>Unlocked</h3>'+S.unlocked.map(u=>`<div class="card">${esc(u)}</div>`).join('');
 const dd=Object.entries(S.days).slice(-7).reverse().map(([d,v])=>`${d}: ${v.p} sessions, ${v.t} tasks`).join('<br>');
 $('#mem').innerHTML=`<div class="card">Visits: ${S.visits}</div><div class="card">Sessions: ${S.sessions} · Streak: ${S.streak}</div><p>${dd||'No history yet.'}</p><h3>Mood history</h3>`+S.moods.slice(0,10).map(m=>`<div class="card">${m.m}<small>${fmt(m.t)}</small></div>`).join('')}
$('#wipe').onclick=()=>{if(confirm('Delete all NEXA data?')){localStorage.removeItem('nexa');location.reload()}};

/* ---------- Secret messages (cooldown) ---------- */
const MSG=["Hey bestie, take a little break!","I'm proud of you!","One more task, we got this!","Drink some water!","You are doing amazing!","Psst... I have a surprise!"];
let lastMsg=Date.now();
setInterval(()=>{if(!$('#msgs').checked||T.run||Date.now()-lastMsg<120000||Math.random()<.6)return;lastMsg=Date.now();say(MSG[Math.floor(Math.random()*MSG.length)])},30000);

/* ---------- Boot / memory ---------- */
S.visits++;const gap=S.last?Math.round((Date.now()-S.last)/36e5):null;S.last=Date.now();save();render();showT();
say(S.visits===1?"Hi! I'm NEXA, nice to meet you!":gap>=24?`Welcome back! I missed you! ${S.sessions} sessions so far 💕`:S.sessions>=10?'Our '+S.sessions+' sessions make me so proud!':'Welcome back!',false);
setPet('happy',0);
