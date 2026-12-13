const $=id=>document.getElementById(id);
async function api(action,data={}) {
  const response=await fetch('/api/auth?action='+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();
  if (!response.ok) throw Error(result.error||'Operação indisponível.');
  return result;
}
async function run(fn) {
  try { $('msg').textContent=''; await fn(); }
  catch (error) { $('msg').textContent=error.message; }
}
const statusNames={active:'Ativo',pending:'Convite pendente',expired:'Convite expirado',suspended:'Suspenso',password:'Aguardando troca de senha'};
const billingNames={authorized:'Assinatura ativa',pending:'Assinatura pendente',paused:'Assinatura pausada',cancelled:'Assinatura cancelada',rejected:'Pagamento recusado'};
const formatDate=value=>new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
let loading=false;
async function load() {
  if (loading) return;
  loading=true;
  try {
    const {users}=await api('admin-list');
    $('panel').hidden=false;
    $('stats').textContent=users.length+' cadastros · '+users.filter(u=>u.status==='active').length+' ativos · '+users.filter(u=>u.status==='pending').length+' convites pendentes';
    $('list').replaceChildren(...users.map(renderUser));
  } finally { loading=false; }
}
function button(label,fn) {
  const el=document.createElement('button');
  el.type='button';
  el.textContent=label;
  el.onclick=()=>run(async()=>{
    el.disabled=true;
    try { await fn(); } finally { el.disabled=false; }
  });
  return el;
}
function renderUser(user) {
  const article=document.createElement('article');
  const title=document.createElement('strong');
  title.textContent=user.email+' · '+(statusNames[user.status]||user.status);
  article.append(title);
  const fields=[user.sale_ref&&'Pedido '+user.sale_ref,user.invited_at&&'Convite criado em '+formatDate(user.invited_at),
    user.activated_at&&'Conta ativada em '+formatDate(user.activated_at),
    user.pending&&user.invite_expires_at&&'Validade '+formatDate(user.invite_expires_at),
    billingNames[user.mp_subscription_status]||'Sem assinatura',user.mp_subscription_updated_at&&'Atualizada em '+formatDate(user.mp_subscription_updated_at)].filter(Boolean);
  if (fields.length) {
    const meta=document.createElement('p');
    meta.textContent=fields.join(' · ');
    article.append(meta);
  }
  const actions=document.createElement('div');
  actions.append(button(user.mp_subscription_status==='authorized'?'Assinatura ativa · R$ 8,99/mês':'Gerar link · R$ 8,99/mês',async()=>{
    if (user.mp_subscription_status==='authorized') return;
    const result=await api('subscription-link',{id:user.id});
    const holder=document.createElement('p');
    const link=document.createElement('a');
    link.href=result.url; link.target='_blank'; link.rel='noopener noreferrer';
    link.textContent='Abrir checkout Mercado Pago para '+user.email;
    holder.append(link); article.append(holder); link.focus();
  }));
  actions.append(button(user.active?'Suspender acesso':'Liberar acesso',async()=>{
    const label=user.active?'Suspender':'Liberar';
    if (!confirm(label+' o acesso de '+user.email+'?')) return;
    await api(user.active?'admin-block':'admin-enable',{id:user.id});
    await load();
  }));
  if (!user.pending) actions.append(button('Redefinir senha',async()=>{
    const password=prompt('Nova senha temporária (mínimo de 12 caracteres)');
    if (!password) return;
    await api('admin-reset',{id:user.id,password});
    $('msg').textContent='Senha redefinida. As sessões anteriores foram encerradas.';
  }));
  if (user.pending && user.active) actions.append(button('Gerar novo convite',async()=>{
    if (!confirm('Gerar um link novo e invalidar o link anterior?')) return;
    const result=await api('admin-reinvite',{email:user.email});
    showInvite(result);
    await load();
  }));
  article.append(actions);
  return article;
}
function showInvite(result) {
  $('inviteResult').hidden=false;
  $('inviteLink').value=new URL('/convite.html#'+result.code,location.origin).href;
  $('inviteExpiry').textContent='Válido até '+formatDate(result.expiresAt)+'.';
}
$('copyInvite').onclick=()=>run(async()=>{
  try {
    await navigator.clipboard.writeText($('inviteLink').value);
    $('msg').textContent='Link copiado.';
  } catch {
    $('inviteLink').focus();
    $('inviteLink').select();
    $('msg').textContent='Copie o link selecionado.';
  }
});
$('invite').onsubmit=event=>{
  event.preventDefault();
  const form=event.currentTarget;
  run(async()=>{
    const submit=form.querySelector('button');
    submit.disabled=true;
    try {
      const result=await api('admin-invite',Object.fromEntries(new FormData(form)));
      form.reset();
      showInvite(result);
      await load();
    } finally { submit.disabled=false; }
  });
};
$('manualAccess').onsubmit=event=>{
  event.preventDefault();
  const form=event.currentTarget;
  run(async()=>{
    const submit=form.querySelector('button');
    submit.disabled=true;
    try {
      await api('create',Object.fromEntries(new FormData(form)));
      form.reset();
      await load();
      $('msg').textContent='Acesso criado. Informe a senha temporária ao cliente por um canal privado.';
    } finally {submit.disabled=false}
  });
};
$('exit').onclick=()=>run(async()=>{await api('logout');location.replace('/')});
$('setup').hidden=!location.hash.startsWith('#ativar');
if (!$('setup').hidden) $('setup').open=true;
$('activate').onsubmit=event=>{
  event.preventDefault();
  const data=Object.fromEntries(new FormData(event.currentTarget));
  run(async()=>{await api('setup-admin',data);location.replace('/')});
};
$('refreshClients').onclick=()=>run(load);
if ($('setup').hidden) {
  run(load);
  setInterval(()=>{if (!document.hidden && !$('panel').hidden) load().catch(()=>{})},30000);
  document.addEventListener('visibilitychange',()=>{if (!document.hidden && !$('panel').hidden) load().catch(()=>{})});
}
