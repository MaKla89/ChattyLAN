"use strict";
/*
 * ChattyLAN server — zero-dependency Node.js backend (no npm install needed).
 *
 * Serves index.html and adds multi-user support:
 *   - username + password login, passwords hashed with scrypt (per-user salt)
 *   - sliding session cookies (HttpOnly, SameSite=Lax, default 7 days idle,
 *     refreshed on every authenticated request, persisted to disk)
 *   - per-user data storage (settings + chats) under DATA_DIR/users/
 *   - self-service registration, capped at MAX_USERS (default 10)
 *   - login lockout (15 minutes) after 5 failures per IP + account, 20 per IP
 *
 * Meant for a trusted LAN or a VPN, not for direct exposure to the internet.
 *
 * Env vars:
 *   PORT          listen port            (default 80)
 *   HOST          bind address           (default 0.0.0.0)
 *   DATA_DIR      where users/sessions/chat data live (default ./data)
 *   MAX_USERS     registration cap       (default 10)
 *   SESSION_DAYS  session idle timeout   (default 7; sliding — activity extends it)
 *   DATA_KEY      if set, per-user chat data is encrypted at rest (AES-256-GCM);
 *                 without it the data files are plain JSON
 *   ALLOW_REGISTER  set to "0" to disable self-registration entirely
 *   FORCE_SECURE  set to "1" if TLS is terminated in front of this server
 *   TRUST_PROXY   set to "1" only behind a reverse proxy: takes the client IP
 *                 from the last X-Forwarded-For entry
 *   INITIAL_USER / INITIAL_PASSWORD
 *                 if set and no users exist yet, this account is created on
 *                 first start (password must be >= 8 chars). This account is
 *                 the admin: it gets a "Users" button in the UI that lists all
 *                 registered users with their last login date/time.
 *   RESET_PASSWORD  set to "1" for one start to give the existing INITIAL_USER
 *                 the INITIAL_PASSWORD again (forgotten admin password)
 */
const http=require('http');
const fs=require('fs');
const path=require('path');
const crypto=require('crypto');

const PORT=+(process.env.PORT||80);
const HOST=process.env.HOST||'0.0.0.0';
const DATA_DIR=process.env.DATA_DIR||path.join(__dirname,'data');
const MAX_USERS=Math.max(1,+(process.env.MAX_USERS||10));
const SESSION_MS=Math.max(1,+(process.env.SESSION_DAYS||7))*86400e3;
const TRUST_PROXY=process.env.TRUST_PROXY==='1';
const COOKIE='chatty_session';
const MAX_BODY=24*1024*1024; // 24 MB: chat JSON incl. downscaled base64 image attachments (MAX_SAVE in index.html)
const MAX_CHATS=5000,MAX_NOTEBOOKS=500,MAX_MESSAGES=20000; // per user / per chat; more is refused, never cut off
const MAX_AUTH_BODY=16*1024; // login/register take a username and a password; anyone can call them

/* optional at-rest encryption for per-user chat data (AES-256-GCM) */
const DATA_KEY_BUF=process.env.DATA_KEY?crypto.scryptSync(process.env.DATA_KEY,'chattylan-data-key-v1',32):null;
const ENC_PREFIX=Buffer.from('enc:v1:'); // 7 bytes; file = prefix + iv(12) + tag(16) + ciphertext
function encBuf(buf){
  const iv=crypto.randomBytes(12);
  const c=crypto.createCipheriv('aes-256-gcm',DATA_KEY_BUF,iv);
  const ct=Buffer.concat([c.update(buf),c.final()]);
  return Buffer.concat([ENC_PREFIX,iv,c.getAuthTag(),ct]);
}
function decBuf(raw){
  const iv=raw.subarray(7,19),tag=raw.subarray(19,35),ct=raw.subarray(35);
  const d=crypto.createDecipheriv('aes-256-gcm',DATA_KEY_BUF,iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct),d.final()]);
}

fs.mkdirSync(DATA_DIR,{recursive:true});
const USER_DATA_DIR=path.join(DATA_DIR,'users');
fs.mkdirSync(USER_DATA_DIR,{recursive:true});
const USERS_FILE=path.join(DATA_DIR,'users.json');
const SESSIONS_FILE=path.join(DATA_DIR,'sessions.json');

/* ---------- persistence ---------- */
/* A corrupt users/sessions file must never look like "no users": the next save
   would then overwrite (destroy) the real data. On parse failure the damaged
   file is moved aside and the server refuses to start until it is restored. */
function loadJSON(file,d){
  let raw;try{raw=fs.readFileSync(file,'utf8')}catch{return d} // missing file -> default
  try{return JSON.parse(raw)}
  catch(e){
    const bad=file+'.corrupt-'+new Date().toISOString().replace(/[:.]/g,'-');
    try{fs.renameSync(file,bad)}catch{}
    console.error('FATAL: '+file+' is not valid JSON ('+e.message+'). Moved it to '+bad+
      ' — restore or delete that file and restart. Refusing to start with empty user/session data.');
    process.exit(1);
  }
}
/* Atomic replace: write a temp file in the same dir, then rename over the
   target. A crash mid-write leaves the previous file intact instead of a
   truncated one. mode 0600: users.json holds password hashes, sessions.json
   live session tokens, user files hold chat history (and API keys). */
function writeFileAtomic(file,data){
  const tmp=file+'.'+process.pid+'.tmp';
  fs.writeFileSync(tmp,data,{mode:0o600});
  fs.renameSync(tmp,file);
}
/* no prototype: these are looked up with names and tokens the client sends, and
   "__proto__" or "constructor" must not find anything */
const dict=o=>Object.assign(Object.create(null),o);
let users=dict(loadJSON(USERS_FILE,{}));    // key(lowercase) -> {name, salt, hash, admin?, lastLogin?}
let sessions=dict(loadJSON(SESSIONS_FILE,{})); // token -> {user, exp, savedAt?}
{const n=Object.keys(sessions).length;
 for(const t of Object.keys(sessions))if(sessions[t].exp<Date.now())delete sessions[t];
 if(Object.keys(sessions).length!==n)saveSessions();} // persist the purge
function saveUsers(){writeFileAtomic(USERS_FILE,JSON.stringify(users,null,2))}
function saveSessions(){writeFileAtomic(SESSIONS_FILE,JSON.stringify(sessions,null,2))}

/* per-user chat data (encrypted at rest when DATA_KEY is set).
   Throws on key mismatch so a wrong key can never be masked as "empty data"
   and silently overwrite the file on the next save. */
function loadUserData(file){
  let raw;try{raw=fs.readFileSync(file)}catch{return null} // no file yet -> empty
  if(raw.subarray(0,ENC_PREFIX.length).equals(ENC_PREFIX)){
    if(!DATA_KEY_BUF)throw new Error('data file is encrypted but DATA_KEY is not set');
    try{return JSON.parse(decBuf(raw).toString('utf8'))}
    catch(e){throw new Error('cannot decrypt user data (wrong DATA_KEY?)')}
  }
  return JSON.parse(raw.toString('utf8'));
}
function saveUserData(file,obj){
  const buf=Buffer.from(JSON.stringify(obj));
  writeFileAtomic(file,DATA_KEY_BUF?encBuf(buf):buf);
}

/* ---------- passwords (scrypt) ---------- */
const SCRYPT={N:16384,r:8,p:1};
function hashPassword(pw,salt){return crypto.scryptSync(pw,Buffer.from(salt,'hex'),64,SCRYPT).toString('hex')}
function verifyPassword(pw,rec){
  const h=crypto.scryptSync(pw,Buffer.from(rec.salt,'hex'),64,SCRYPT);
  const stored=Buffer.from(rec.hash||'','hex');
  return stored.length===h.length&&crypto.timingSafeEqual(h,stored);
}
const validPassword=p=>typeof p==='string'&&p.length>=8&&p.length<=128;
/* a new password ends the user's sessions, except the one that is given */
function setPassword(key,pw,keep){
  const salt=crypto.randomBytes(16).toString('hex');
  Object.assign(users[key],{salt,hash:hashPassword(pw,salt)});
  saveUsers();
  for(const t of Object.keys(sessions))if(sessions[t].user===key&&t!==keep)delete sessions[t];
  saveSessions();
}
/* checked when the account doesn't exist, so that the response time doesn't tell */
const DUMMY_REC={salt:crypto.randomBytes(16).toString('hex'),hash:crypto.randomBytes(64).toString('hex')};

/* optional initial account (handy for NAS first boot) — always the admin */
if(process.env.INITIAL_USER){
  const u=process.env.INITIAL_USER,p=process.env.INITIAL_PASSWORD||'';
  const key=u.toLowerCase();
  if(!Object.keys(users).length){
    if(validUsername(u)&&p.length>=8){
      const salt=crypto.randomBytes(16).toString('hex');
      users[key]={name:u,salt,hash:hashPassword(p,salt),admin:true};
      saveUsers();
      console.log('Created initial user "'+u+'" from INITIAL_USER/INITIAL_PASSWORD.');
    }else{
      console.warn('INITIAL_USER is set but invalid (need valid username + password >= 8 chars).');
    }
  }else if(users[key]&&!users[key].admin){ // migration: promote pre-existing account
    users[key].admin=true;
    saveUsers();
    console.log('Promoted existing user "'+u+'" to admin.');
  }
  if(process.env.RESET_PASSWORD==='1'&&users[key]){
    if(validPassword(p)){
      setPassword(key,p);
      console.warn('Reset the password of "'+u+'" to INITIAL_PASSWORD. Remove RESET_PASSWORD now, or every start does it again.');
    }else console.warn('RESET_PASSWORD is set, but INITIAL_PASSWORD must have 8\u2013128 characters.');
  }
}

/* ---------- audit logging ---------- */
const AUDIT_FILE=path.join(DATA_DIR,'audit.log');
const AUDIT_MAX=5*1024*1024; // then it moves to audit.log.1, replacing the previous one
function audit(event,details={}){
  const entry=JSON.stringify({ts:new Date().toISOString(),event,...details})+'\n';
  try{if(fs.statSync(AUDIT_FILE).size>AUDIT_MAX)fs.renameSync(AUDIT_FILE,AUDIT_FILE+'.1')}catch{}
  try{fs.appendFileSync(AUDIT_FILE,entry,{mode:0o600})}catch{}
  console.log('[audit]',entry.trim());
}

/* ---------- rate limiting (per client, per endpoint class) ---------- */
/* a client is a session once signed in, else an IP: people behind one proxy or NAT
   then don't use up each other's limit */
const rateLimits=new Map(); // client -> {class -> {count, resetAt}}
const RATE_LIMITS={
  auth:{window:60e3,max:10},   // login/register/password: 10 per minute, always per IP
  api:{window:60e3,max:120},   // general API: 120 per minute
  data:{window:60e3,max:300},  // data sync: every open tab polls 12 times a minute
};
function rateLimitKey(path){
  if(path==='/api/login'||path==='/api/register'||path==='/api/password')return'auth';
  if(path==='/api/data')return'data';
  return'api';
}
function checkRateLimit(req,ip,path){
  const cls=rateLimitKey(path);
  const limit=RATE_LIMITS[cls];
  const now=Date.now();
  const client=cls!=='auth'&&getSession(req)?'session '+parseCookies(req)[COOKIE]:ip;
  let entry=rateLimits.get(client);
  if(!entry){entry={};rateLimits.set(client,entry)}
  let bucket=entry[cls];
  if(!bucket||bucket.resetAt<now){bucket={count:0,resetAt:now+limit.window};entry[cls]=bucket}
  bucket.count++;
  if(bucket.count>limit.max){
    return{limited:true,first:bucket.count===limit.max+1,retryAfter:Math.ceil((bucket.resetAt-now)/1000)};
  }
  return{limited:false};
}
// cleanup idle rate limit entries
setInterval(()=>{
  const now=Date.now();
  for(const [ip,entry] of rateLimits){
    for(const cls of Object.keys(entry))if(entry[cls].resetAt<now)delete entry[cls];
    if(!Object.keys(entry).length)rateLimits.delete(ip);
  }
},60e3).unref();

/* ---------- login throttle ---------- */
/* Two counters: per IP + account, and per IP with a higher limit against trying many
   accounts. Someone failing on one account then doesn't lock out everybody else who
   shares the address. A good login clears only its own account's counter, so signing in
   to your own account doesn't buy more guesses at another one. */
const FAIL_MS=15*60e3;
const fails=new Map(); // key -> {n, t}
const failKeys=(ip,u)=>[[ip+' '+u.slice(0,32),5],[ip,20]];
function throttled(ip,u){
  return failKeys(ip,u).some(([k,max])=>{
    const f=fails.get(k);
    return !!f&&f.n>=max&&Date.now()-f.t<FAIL_MS;
  });
}
function noteFail(ip,u){
  const now=Date.now();
  for(const [k] of failKeys(ip,u)){
    const f=fails.get(k);
    fails.set(k,{n:f&&now-f.t<FAIL_MS?f.n+1:1,t:now});
  }
}
// drop expired entries so the Map can't grow without bound
setInterval(()=>{
  const now=Date.now();
  for(const [k,f] of fails)if(now-f.t>=FAIL_MS)fails.delete(k);
},FAIL_MS).unref();

/* ---------- helpers ---------- */
function validUsername(u){return typeof u==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{1,31}$/.test(u)}
function regOpen(){return process.env.ALLOW_REGISTER!=='0'&&Object.keys(users).length<MAX_USERS}

function httpError(status,msg){const e=new Error(msg);e.status=status;return e} // the request handler answers with it
function readBody(req,max){
  return new Promise((resolve,reject)=>{
    let size=0;let chunks=[];
    req.on('data',c=>{
      size+=c.length;
      if(size>max){chunks=[];reject(httpError(413,'Request is too large.'))} // the response closes the connection
      else chunks.push(c);
    });
    req.on('end',()=>resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error',reject);
  });
}
/* Only application/json: another website can make the browser post plain text or form data
   here without asking, but JSON needs a CORS preflight, which this server never grants. */
async function readJSON(req,max=MAX_BODY){
  if(!/^application\/json\s*(;|$)/i.test(req.headers['content-type']||''))throw httpError(415,'Content-Type must be application/json');
  const body=await readBody(req,max);
  let j;try{j=JSON.parse(body||'{}')}catch{throw httpError(400,'invalid JSON')}
  if(!j||typeof j!=='object'||Array.isArray(j))throw httpError(400,'invalid JSON');
  return j;
}
function clientIp(req){
  const fwd=TRUST_PROXY&&String(req.headers['x-forwarded-for']||'').split(',').pop().trim();
  return (fwd||req.socket.remoteAddress||'?').slice(0,64);
}
function json(res,code,obj,headers={}){
  const body=JSON.stringify(obj);
  res.writeHead(code,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers,'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)});
  res.end(body);
}
/* what a notebook summary (or an older version of it) was written from: message count per
   chat, and which chats were marked priority */
function cleanCovered(o){
  const c=o&&o.covered,p=o&&o.coveredPriority;
  return{
    covered:c&&typeof c==='object'&&!Array.isArray(c)
      ?Object.fromEntries(Object.entries(c).filter(([k,v])=>k.length<=64&&Number.isFinite(v)).slice(0,MAX_CHATS))
      :{},
    coveredPriority:Array.isArray(p)?p.filter(k=>typeof k==='string'&&k.length<=64).slice(0,MAX_CHATS):[]
  };
}
/* Keep only the known shape of what a client sends (defense in depth). */
const MAX_TEXT=2100000; // a document; index.html reads at most ATT.maxText characters per file
function cleanSettings(s){
  return{
    baseUrl:typeof s?.baseUrl==='string'?s.baseUrl.slice(0,512):'',
    apiKey:typeof s?.apiKey==='string'?s.apiKey.slice(0,512):'',
    model:typeof s?.model==='string'?s.model.slice(0,256):'',
    systemPrompt:typeof s?.systemPrompt==='string'?s.systemPrompt.slice(0,200000):'',
    contextTokens:Number.isInteger(s?.contextTokens)&&s.contextTokens>=1024&&s.contextTokens<=1e8?s.contextTokens:0 // 0 = not set
  };
}
function cleanChat(c){
  return{
    id:String(c&&c.id||'').slice(0,64),
    title:String((c&&c.title)||'Chat').slice(0,200),
    createdAt:Number.isFinite(c&&c.createdAt)?c.createdAt:0,
    notebookId:typeof c?.notebookId==='string'?c.notebookId.slice(0,64):null,
    priority:!!(c&&c.priority),
    effort:typeof c?.effort==='string'&&/^[a-z]{1,16}$/.test(c.effort)?c.effort:'', // reasoning level, '' = default
    // pass-1 digest cache for notebook summaries (regenerated when the chat changes)
    digest:typeof c?.digest==='string'?c.digest.slice(0,8000):'',
    digestMsgCount:Number.isFinite(c?.digestMsgCount)?c.digestMsgCount:0,
    digestTok:Number.isFinite(c?.digestTok)?c.digestTok:0,
    digestSourceCap:Number.isFinite(c?.digestSourceCap)?c.digestSourceCap:0,
    digestAt:Number.isFinite(c?.digestAt)?c.digestAt:0,
    digestVer:Number.isFinite(c?.digestVer)?c.digestVer:0,
    messages:Array.isArray(c&&c.messages)?c.messages.map(m=>({
      role:m&&m.role==='user'?'user':'assistant',
      content:m&&typeof m.content==='string'?m.content:'',
      reasoning:m&&typeof m.reasoning==='string'?m.reasoning:'',
      error:m&&typeof m.error==='string'?m.error.slice(0,1000):'', // why the answer failed or was cut off
      // when the message was written — the notebook summary uses this for recency
      ts:Number.isFinite(m&&m.ts)?m.ts:0,
      // per-message attachments (client downscales images to <1.5 MB base64; caps here are defense in depth)
      atts:Array.isArray(m&&m.atts)?m.atts.slice(0,100).map(a=>({
        kind:a&&a.kind==='image'?'image':'text',
        name:String(a&&a.name||'').slice(0,200),
        dataUrl:a&&typeof a.dataUrl==='string'?a.dataUrl.slice(0,8000000):'',
        text:a&&typeof a.text==='string'?a.text.slice(0,MAX_TEXT):'',
        note:String(a&&a.note||'').slice(0,200)
      })).filter(a=>a.dataUrl||a.text):[]
    })):[],
    // conversation-level documents, injected as context into every request of the chat
    docs:Array.isArray(c&&c.docs)?c.docs.slice(0,100).map(d=>({
      kind:'text',
      name:String(d&&d.name||'').slice(0,200),
      text:d&&typeof d.text==='string'?d.text.slice(0,MAX_TEXT):'',
      note:String(d&&d.note||'').slice(0,200),
      ...(typeof d?.range==='string'&&d.range?{range:d.range.slice(0,200)}:{}) // chosen pages of a PDF
    })).filter(d=>d.text):[],
  };
}
function cleanNotebook(n){
  return{
    id:String(n&&n.id||'').slice(0,64),
    title:String((n&&n.title)||'Notebook').slice(0,200),
    createdAt:Number.isFinite(n&&n.createdAt)?n.createdAt:0,
    summary:typeof n?.summary==='string'?n.summary.slice(0,32000):'',
    detail:typeof n?.detail==='string'?n.detail.slice(0,16):'standard',
    summaryDetail:typeof n?.summaryDetail==='string'?n.summaryDetail.slice(0,16):'',
    summaryAt:Number.isFinite(n&&n.summaryAt)?n.summaryAt:0,
    summaryHistory:Array.isArray(n&&n.summaryHistory)?n.summaryHistory.slice(0,10).map(v=>({
      summary:typeof v?.summary==='string'?v.summary.slice(0,32000):'',
      summaryAt:Number.isFinite(v&&v.summaryAt)?v.summaryAt:0,
      summaryDetail:typeof v?.summaryDetail==='string'?v.summaryDetail.slice(0,16):'',
      ...cleanCovered(v)
    })).filter(v=>v.summary):[],
    ...cleanCovered(n)
  };
}
/* Every chat and notebook carries the rev of the save that last changed it. A client that
   missed some saves can then tell what changed on another device and merge it. */
function stampRevs(items,before,clean,rev){
  const old=new Map((Array.isArray(before)?before:[]).map(x=>[x.id,x]));
  return items.map(x=>{
    const o=old.get(x.id);
    return{...x,rev:o&&JSON.stringify(clean(o))===JSON.stringify(x)?o.rev||0:rev};
  });
}
function parseCookies(req){
  const out={};
  for(const part of (req.headers.cookie||'').split(';')){
    const i=part.indexOf('=');
    if(i>0){
      // a malformed % escape must not throw (URIError) and 500 every request from that client
      let v;try{v=decodeURIComponent(part.slice(i+1).trim())}catch{v=part.slice(i+1).trim()}
      out[part.slice(0,i).trim()]=v;
    }
  }
  return out;
}
function isSecure(req){return process.env.FORCE_SECURE==='1'||req.headers['x-forwarded-proto']==='https'}
function sessionCookie(token,secure){
  return COOKIE+'='+token+'; Path=/; HttpOnly; SameSite=Lax'+(secure?'; Secure':'')+'; Max-Age='+Math.floor(SESSION_MS/1000);
}
function getSession(req){
  const t=parseCookies(req)[COOKIE];
  if(!t||!sessions[t])return null;
  // expired, or the account was removed from users.json
  if(sessions[t].exp<Date.now()||!users[sessions[t].user]){delete sessions[t];saveSessions();return null}
  return sessions[t];
}
function currentUser(req,res){
  const s=getSession(req);
  if(!s)return null;
  const t=parseCookies(req)[COOKIE];
  // sliding: extend the session and re-issue the cookie so the browser's
  // Max-Age slides with it (otherwise the client would drop out after one
  // fixed SESSION_DAYS window even while actively used). The in-memory exp
  // slides on every request, but the disk write is throttled — with the UI
  // polling every few seconds, writing sessions.json per request is pure
  // flash wear on a NAS and a race between concurrent requests.
  const now=Date.now();
  s.exp=now+SESSION_MS;
  if(!s.savedAt||now-s.savedAt>60e3){
    s.savedAt=now;
    saveSessions();
  }
  res.setHeader('Set-Cookie',sessionCookie(t,isSecure(req)));
  return s.user;
}
function newSession(res,req,key){
  const token=crypto.randomBytes(32).toString('hex');
  const csrf=crypto.randomBytes(32).toString('hex');
  sessions[token]={user:key,exp:Date.now()+SESSION_MS,savedAt:Date.now(),csrf};
  saveSessions();
  res.setHeader('Set-Cookie',sessionCookie(token,isSecure(req)));
}
/* Verify CSRF token for state-changing requests.
   Compares X-CSRF-Token header with the session's token. */
function verifyCsrf(req,session){
  if(!session)return false;
  const header=req.headers['x-csrf-token'];
  if(!header||!session.csrf)return false;
  const a=Buffer.from(header),b=Buffer.from(session.csrf);
  return a.length===b.length&&crypto.timingSafeEqual(a,b); // timingSafeEqual throws on different lengths
}

/* ---------- static HTML (cached; re-read when index.html changes on disk) ---------- */
const INDEX_FILE=path.join(__dirname,'index.html');
let htmlCache=null,htmlMtime=0,htmlCsp='';
function readIndexHtml(){
  let st;try{st=fs.statSync(INDEX_FILE)}catch{return null}
  if(!htmlCache||st.mtimeMs!==htmlMtime){htmlCache=fs.readFileSync(INDEX_FILE);htmlMtime=st.mtimeMs;htmlCsp=buildCsp(htmlCache.toString('utf8'))}
  return htmlCache;
}
/* Allow exactly the inline script in index.html, by its hash. Markup that slipped through
   the escaping of a model's answer could then still not run a script. */
function buildCsp(html){
  const hashes=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(m=>"'sha256-"+crypto.createHash('sha256').update(m[1].replace(/\r\n?/g,'\n')).digest('base64')+"'");
  return"default-src 'none'; script-src 'self' "+hashes.join(' ')+"; worker-src 'self' blob:; style-src 'unsafe-inline'; font-src 'self'; connect-src 'self' http: https:; img-src blob: data:; "+
    // these are not covered by default-src; frame-ancestors is also ignored in a <meta> CSP
    "base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
}

/* vendored pdf.js (index.html lazy-loads vendor/pdf.min.js when a PDF is attached) and the Geist font.
   Only files inside VENDOR_DIR are served, and only these names — no traversal. */
const VENDOR_DIR=path.join(__dirname,'vendor');
const VENDOR_FILES={'pdf.min.js':'text/javascript','pdf.worker.min.js':'text/javascript','geist-latin.woff2':'font/woff2'};
function serveVendor(res,req,name){
  const mime=VENDOR_FILES[name];
  if(!mime)return json(res,404,{error:'not found'});
  let buf;try{buf=fs.readFileSync(path.join(VENDOR_DIR,name))}catch{return json(res,404,{error:'file is missing from the vendor/ folder'})}
  res.writeHead(200,{'Content-Type':mime,'Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff','Content-Length':buf.length});
  res.end(buf);
}

/* ---------- server ---------- */
const server=http.createServer(async(req,res)=>{
  const ip=clientIp(req);
  try{
    let url;try{url=new URL(req.url,'http://localhost')}catch{throw httpError(400,'bad request')}
    // Rate limiting for all API endpoints
    if(url.pathname.startsWith('/api/')){
      const rl=checkRateLimit(req,ip,url.pathname);
      if(rl.limited){
        if(rl.first)audit('rate_limit_exceeded',{ip,path:url.pathname});
        return json(res,429,{error:'Rate limit exceeded. Try again later.'},{ 'Retry-After':String(rl.retryAfter)});
      }
    }

    if(url.pathname==='/api/status'){
      return json(res,200,{canRegister:regOpen(),maxUsers:MAX_USERS});
    }

    if(url.pathname==='/api/register'&&req.method==='POST'){
      if(!regOpen())return json(res,403,{error:'Registration is closed (user limit reached or disabled).'});
      const j=await readJSON(req,MAX_AUTH_BODY);
      if(!regOpen())return json(res,403,{error:'Registration is closed (user limit reached or disabled).'}); // others may have registered meanwhile
      const u=String(j.username||'').trim(),p=j.password;
      if(!validUsername(u))return json(res,400,{error:'Username must be 2\u201332 chars: letters, digits, _ . -'});
      if(!validPassword(p))return json(res,400,{error:'Password must be 8\u2013128 characters.'});
      const key=u.toLowerCase();
      if(users[key])return json(res,409,{error:'Username already taken.'});
      const salt=crypto.randomBytes(16).toString('hex');
      users[key]={name:u,salt,hash:hashPassword(p,salt),lastLogin:new Date().toISOString()};
      saveUsers();
      newSession(res,req,key);
      audit('user_registered',{ip,user:u});
      return json(res,200,{user:u,admin:false});
    }

    if(url.pathname==='/api/login'&&req.method==='POST'){
      const j=await readJSON(req,MAX_AUTH_BODY);
      const u=String(j.username||'').trim().toLowerCase(),p=j.password;
      if(throttled(ip,u))return json(res,429,{error:'Too many failed attempts \u2014 try again in 15 minutes.'});
      const rec=users[u];
      if(!verifyPassword(typeof p==='string'?p:'',rec||DUMMY_REC)||!rec){
        noteFail(ip,u);
        audit('login_failed',{ip,user:validUsername(u)?u:'(invalid name)'}); // could be anything, even a password
        return json(res,401,{error:'Invalid username or password.'});
      }
      fails.delete(failKeys(ip,u)[0][0]);
      rec.lastLogin=new Date().toISOString();
      saveUsers();
      newSession(res,req,u);
      audit('login_success',{ip,user:rec.name});
      return json(res,200,{user:rec.name,admin:!!rec.admin});
    }

    if(url.pathname==='/api/logout'&&req.method==='POST'){
      const s=getSession(req);
      if(s&&!verifyCsrf(req,s)){
        audit('csrf_failed',{ip,path:url.pathname});
        return json(res,403,{error:'Invalid or missing CSRF token.'});
      }
      const t=parseCookies(req)[COOKIE];
      if(t&&sessions[t]){delete sessions[t];saveSessions();audit('logout',{ip,user:s.user})}
      res.setHeader('Set-Cookie',COOKIE+'=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
      return json(res,200,{ok:true});
    }

    if(url.pathname==='/api/me'){
      const u=currentUser(req,res);
      if(!u)return json(res,401,{error:'not logged in'});
      const s=getSession(req);
      // sessions created before CSRF tokens existed have none; without one every save
      // and the logout would be refused until the session expired
      if(!s.csrf){s.csrf=crypto.randomBytes(32).toString('hex');saveSessions()}
      return json(res,200,{user:users[u]?users[u].name:u,admin:!!(users[u]&&users[u].admin),csrf:s.csrf});
    }

    if((url.pathname==='/api/password'||url.pathname==='/api/users/reset')&&req.method==='POST'){
      const u=currentUser(req,res);
      if(!u)return json(res,401,{error:'not logged in'});
      if(!verifyCsrf(req,getSession(req))){
        audit('csrf_failed',{ip,user:u,path:url.pathname});
        return json(res,403,{error:'Invalid or missing CSRF token.'});
      }
      const j=await readJSON(req,MAX_AUTH_BODY);
      if(url.pathname==='/api/password'){
        if(throttled(ip,u))return json(res,429,{error:'Too many failed attempts \u2014 try again in 15 minutes.'});
        if(!verifyPassword(typeof j.current==='string'?j.current:'',users[u])){
          noteFail(ip,u);
          audit('password_change_failed',{ip,user:u});
          return json(res,400,{error:'The current password is wrong.'});
        }
        if(!validPassword(j.password))return json(res,400,{error:'Password must be 8\u2013128 characters.'});
        setPassword(u,j.password,parseCookies(req)[COOKIE]);
        audit('password_changed',{ip,user:u});
        return json(res,200,{ok:true});
      }
      if(!users[u].admin)return json(res,403,{error:'forbidden'});
      const key=String(j.user||'').toLowerCase();
      if(!users[key]||key===u)return json(res,400,{error:'Unknown user.'});
      const password=crypto.randomBytes(9).toString('base64url');
      setPassword(key,password);
      audit('password_reset',{ip,user:key,by:u});
      return json(res,200,{password});
    }

    if(url.pathname==='/api/users'){
      const u=currentUser(req,res);
      if(!u)return json(res,401,{error:'not logged in'});
      if(!(users[u]&&users[u].admin))return json(res,403,{error:'forbidden'});
      audit('admin_users_listed',{ip,user:u});
      return json(res,200,{users:Object.values(users).map(r=>({name:r.name,lastLogin:r.lastLogin||null}))});
    }

    if(url.pathname==='/api/data'&&(req.method==='GET'||req.method==='PUT'||req.method==='POST')){
      const u=currentUser(req,res);
      if(!u)return json(res,401,{error:'not logged in'});
      // CSRF protection for state-changing requests
      if(req.method!=='GET'){
        const s=getSession(req);
        if(!verifyCsrf(req,s)){
          audit('csrf_failed',{ip,user:u,path:url.pathname});
          return json(res,403,{error:'Invalid or missing CSRF token.'});
        }
      }
      const file=path.join(USER_DATA_DIR,u+'.json'); // u is validated -> no path traversal
      if(req.method==='GET'){
        // the page says which sign-in it belongs to: another tab may have signed in as someone else
        if(req.headers['x-csrf-token']&&!verifyCsrf(req,getSession(req)))return json(res,403,{error:'signed in again elsewhere'});
        let data;try{data=loadUserData(file)}catch(e){return json(res,500,{error:e.message})}
        if(!data)data={settings:{},chats:[],notebooks:[]};
        const etag='"'+(data.rev||0)+'"'; // rev is bumped on every PUT -> cheap change detection for other devices
        if(req.headers['if-none-match']===etag)return res.writeHead(304).end();
        return json(res,200,data,{ETag:etag});
      }
      const j=await readJSON(req);
      if(!Array.isArray(j.chats)||!Array.isArray(j.notebooks))return json(res,400,{error:'chats and notebooks are required'});
      if(j.chats.length>MAX_CHATS)return json(res,413,{error:'the limit of '+MAX_CHATS+' chats is reached. Export and delete some'});
      if(j.notebooks.length>MAX_NOTEBOOKS)return json(res,413,{error:'the limit of '+MAX_NOTEBOOKS+' notebooks is reached. Delete some'});
      const long=j.chats.find(c=>Array.isArray(c?.messages)&&c.messages.length>MAX_MESSAGES);
      if(long)return json(res,413,{error:'the chat \u201C'+String(long.title||'').slice(0,60)+'\u201D has more than '+MAX_MESSAGES+' messages. Export or delete it'});
      // refuse to overwrite data we cannot decrypt (wrong/missing DATA_KEY)
      let cur;try{cur=loadUserData(file)}catch(e){return json(res,500,{error:e.message})}
      const curRev=cur&&cur.rev||0;
      /* A save replaces everything, so it must be based on the newest state. Otherwise it would
         undo what another device saved meanwhile: the client then merges and tries again.
         Pages from before v1.8.0 send no baseRev and can't merge; they have to be reloaded. */
      if(j.baseRev===undefined)return json(res,409,{error:'This page is outdated. Reload it.',rev:curRev});
      if(j.baseRev!==curRev)return json(res,409,{error:'Changed on another device.',rev:curRev});
      const rev=curRev+1; // bumped on every write -> other devices detect the change via ETag
      saveUserData(file,{
        settings:cleanSettings(j.settings),
        chats:stampRevs(j.chats.map(cleanChat),cur&&cur.chats,cleanChat,rev),
        notebooks:stampRevs(j.notebooks.map(cleanNotebook),cur&&cur.notebooks,cleanNotebook,rev),
        rev
      });
      return json(res,200,{ok:true,rev});
    }

    if(url.pathname.startsWith('/vendor/')){
      return serveVendor(res,req,url.pathname.slice('/vendor/'.length));
    }

    if(url.pathname==='/'||url.pathname==='/index.html'){
      // served from memory: read once at startup (or if index.html is swapped, by mtime)
      const html=readIndexHtml();
      if(!html)return json(res,500,{error:'index.html is missing next to server.js'});
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache',
        'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
        'Content-Security-Policy':htmlCsp});
      return res.end(html);
    }

    json(res,404,{error:'not found'});
  }catch(e){
    const status=e&&e.status||500;
    if(status===500)console.error(req.method+' '+req.url+' ->',e&&e.stack||e); // client still gets a generic message
    if(res.headersSent)return res.destroy();
    json(res,status,{error:status===500?'internal error':e.message},status===413?{Connection:'close'}:{});
  }
});

server.listen(PORT,HOST,()=>{
  console.log('ChattyLAN listening on http://'+HOST+':'+PORT+' (data: '+DATA_DIR+', max users: '+MAX_USERS+', chat data '+(DATA_KEY_BUF?'encrypted':'unencrypted')+')');
});
