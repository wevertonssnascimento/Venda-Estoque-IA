const loginForm=document.getElementById('loginForm');
const message=document.getElementById('msg');
const generic=document.getElementById('genericLogin');
const key='venda-estoque-entrada';
function readRemembered(){try{return localStorage.getItem(key)||''}catch{return ''}}
function remember(id){try{if(id)localStorage.setItem(key,id);else localStorage.removeItem(key)}catch{}}
const workspace=new URLSearchParams(location.search).get('empresa')||readRemembered();
async function loadEntryBrand() {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(workspace)) return;
  try {
    const response=await fetch('/api/auth?action=login-brand&workspace='+encodeURIComponent(workspace),{cache:'no-store'});
    if (!response.ok) return;
    const {name,logo}=await response.json();
    if (name) {
      document.getElementById('entryName').textContent=name;
      document.getElementById('entryBrandName').textContent='Venda Estoque IA';
    }
    if (logo) {
      const image=document.getElementById('entryLogo');
      image.src=logo;
      image.alt='Logo da empresa';
      image.classList.add('company-logo');
    }
    generic.hidden=!name&&!logo;
  } catch {}
}
generic.onclick=()=>remember('');
loadEntryBrand();
loginForm.onsubmit=async event=>{
  event.preventDefault();
  const submit=loginForm.querySelector('button');
  submit.disabled=true;
  message.textContent='';
  try {
    const response=await fetch('/api/auth?action=login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(loginForm)))});
    const result=await response.json();
    if (response.status===402 && result.billingUrl) { location.assign(result.billingUrl); return; }
    if (!response.ok) throw Error(result.error||'Falha ao entrar.');
    remember(result.workspace);
    location.replace(result.mustChange?'/senha.html?primeiro=1':result.cashier?'/caixa.html':'/app');
  } catch(error){message.textContent=error.message}
  finally {submit.disabled=false}
};
const install=document.getElementById('installEntry');
let deferred;
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  deferred=event;
  install.hidden=false;
});
install.onclick=async()=>{
  if(!deferred) return;
  await deferred.prompt();
  deferred=null;
  install.hidden=true;
};
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent);
if(ios && /Safari/.test(navigator.userAgent) && !navigator.standalone){
  document.getElementById('iosInstall').hidden=false;
}
if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});
