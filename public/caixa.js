const $=id=>document.getElementById(id);
const cash=value=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value/100);
const qtyFormat=value=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:6}).format(value);
const getCents=value=>Math.round((value+Number.EPSILON*Math.max(1,Math.abs(value)))*100);
const paymentLabels={dinheiro:'Dinheiro',pix:'Pix',credito:'Crédito',debito:'Débito',outro:'Outro'};
let snapshot, saleId=crypto.randomUUID(), saving=false;
const cart=new Map();
const payment=$('payment');
const report=(text)=>{$('cashierStatus').textContent=text};
function button(label,action,className='secondary'){
  const el=document.createElement('button');el.type='button';el.className=className;el.textContent=label;el.onclick=action;return el;
}
async function request(action,body){
  const response=await fetch('/api/auth?action='+action,body===undefined?{cache:'no-store'}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  const result=await response.json();
  if(response.status===401)location.replace('/');
  if(!response.ok)throw Error(result.error||'Não foi possível concluir a operação.');
  return result;
}
const find=id=>snapshot?.products.find(p=>p.id===id);
function totals(){
  const total=[...cart].reduce((sum,[id,qty])=>sum+getCents((find(id)?.price||0)*qty),0);
  $('cashierTotal').textContent=cash(total);
  const isCash=payment.elements.method.value==='dinheiro';
  $('cashReceived').hidden=!isCash;
  const received=getCents(Number(payment.elements.received.value));
  $('cashChange').textContent=isCash&&payment.elements.received.value!==''?(received>=total?'Troco '+cash(received-total):'Faltam '+cash(total-received)):'';
  $('completeSale').disabled=saving||!cart.size||[...cart].some(([id,qty])=>!find(id)||qty>find(id).qty||!qty);
  return total;
}
function drawCart(){
  const rows=$('cartRows');rows.replaceChildren();
  for(const [id,qty] of cart){
    const product=find(id);
    const row=document.createElement('tr');
    const name=document.createElement('td');name.textContent=product?product.name+' · '+product.unit:'Produto indisponível';
    const quantity=document.createElement('td');const input=document.createElement('input');
    input.type='number';input.step='.000001';input.min='.000001';input.value=qty;input.setAttribute('aria-label','Quantidade de '+(product?.name||'produto indisponível'));
    input.oninput=()=>{if(saving){input.value=cart.get(id);return}const value=Number(input.value);cart.set(id,value);saleId=crypto.randomUUID();subtotal.textContent=cash(getCents(value*(product?.price||0)));totals()};
    quantity.append(input);
    const subtotal=document.createElement('td');subtotal.textContent=cash(getCents(qty*(product?.price||0)));
    const action=document.createElement('td');action.append(button('Remover',()=>{if(saving)return;cart.delete(id);saleId=crypto.randomUUID();drawCart()}));
    row.append(name,quantity,subtotal,action);rows.append(row);
  }
  $('cartEmpty').hidden=Boolean(cart.size);
  totals();
}
function addProduct(product){
  if(saving)return;
  const qty=(cart.get(product.id)||0)+Math.min(1,product.qty);
  if(qty>product.qty||!qty)return report('Saldo insuficiente para adicionar '+product.name+'.');
  cart.set(product.id,Math.round(qty*1e6)/1e6);saleId=crypto.randomUUID();drawCart();
  $('itemSearch').reset();$('itemResults').replaceChildren();$('itemSearch').elements.query.focus();report('');
}
$('itemSearch').onsubmit=event=>{
  event.preventDefault();
  const value=event.currentTarget.elements.query.value.trim();
  const exact=snapshot.products.find(p=>p.barcode&&p.barcode===value||p.sku.toLowerCase()===value.toLowerCase());
  if(exact)return addProduct(exact);
  const norm=text=>String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const matches=snapshot.products.filter(p=>norm(p.name).includes(norm(value))).slice(0,12);
  $('itemResults').replaceChildren(...matches.map(p=>button(p.name+' · '+p.sku+' · '+qtyFormat(p.qty)+' '+p.unit,()=>addProduct(p))));
  report(matches.length?'':'Nenhum produto encontrado.');
};
function drawSales(){
  const sales=snapshot.sales;
  $('dailyCashier').textContent=sales.length+' vendas · '+cash(sales.reduce((sum,s)=>sum+s.total,0));
  const summary=$('paymentsSummary');summary.replaceChildren();
  for(const [method,label] of Object.entries(paymentLabels)){
    const associated=sales.filter(s=>s.method===method);
    if(!associated.length)continue;
    const item=document.createElement('span');item.textContent=label+' '+cash(associated.reduce((sum,s)=>sum+s.total,0));summary.append(item);
  }
  $('cashierSales').replaceChildren(...sales.map(s=>button((s.operator||'')+' · '+new Date(s.createdAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})+' · '+cash(s.total),()=>receipt(s))));
}
function receipt(sale){
  const content=$('receiptContent');content.replaceChildren();
  const text=document.createElement('p');text.textContent=new Date(sale.createdAt).toLocaleString('pt-BR')+' · '+sale.operator;
  const list=document.createElement('ul');
  for(const line of sale.lines){const li=document.createElement('li');li.textContent=line.name+' × '+qtyFormat(line.qty)+' '+line.unit+' · '+cash(line.total);list.append(li)}
  const total=document.createElement('p');total.textContent='Total '+cash(sale.total)+' · '+paymentLabels[sale.method]+(sale.method==='dinheiro'?' · Troco '+cash(sale.change):'');
  content.append(text,list,total);
  if(!$('receipt').open)$('receipt').showModal();
}
$('printReceipt').onclick=()=>window.print();
$('closeReceipt').onclick=()=>$('receipt').close();
async function load(){
  snapshot=await request('checkout');
  $('cashierReady').hidden=false;
  $('cashierIdentity').textContent=snapshot.operator;
  $('backStore').hidden=!snapshot.owner;
  $('operatorsPanel').hidden=!snapshot.owner;
  drawCart();drawSales();
}
$('reloadCashier').onclick=async()=>{try{await load();report('Estoque atualizado. Confira o carrinho.')}catch(error){report(error.message)}};
payment.oninput=()=>{if(!saving){saleId=crypto.randomUUID();totals()}};
payment.onsubmit=async event=>{
  event.preventDefault();if(saving||!cart.size)return;
  const total=totals(),method=payment.elements.method.value;
  const received=getCents(Number(payment.elements.received.value));
  if(method==='dinheiro'&&(payment.elements.received.value===''||received<total))return report('Informe o valor total recebido.');
  const payload={revision:snapshot.revision,saleId,cart:[...cart].map(([id,qty])=>({id,qty})),payment:{method,received}};
  saving=true;$('itemSearch').querySelector('button').disabled=true;$('reloadCashier').disabled=true;totals();
  try{
    const result=await request('checkout',payload);
    snapshot=result;cart.clear();saleId=crypto.randomUUID();payment.reset();drawCart();drawSales();report('Venda registrada.');
    receipt(result.sale);
  }catch(error){report(error.message)}
  finally{saving=false;$('itemSearch').querySelector('button').disabled=false;$('reloadCashier').disabled=false;totals()}
};
$('cashierExit').onclick=async()=>{try{await request('logout',{});location.replace('/')}catch(error){report(error.message)}};
const operatorStatus=text=>{$('operatorStatus').textContent=text};
async function loadOperators(){
  const {users}=await request('cashier-list',{});
  const current=users.filter(u=>u.active).length;
  $('operatorForm').querySelector('button').disabled=current>=4;
  const list=$('operatorList');list.replaceChildren();
  const summary=document.createElement('p');summary.textContent=current+' de 4 operadores ativos.';list.append(summary);
  for(const user of users){
    const line=document.createElement('article');
    const name=document.createElement('p');name.textContent=user.operator_name+' · '+user.email+' · '+(!user.active?'Suspenso':user.must_change_password?'Aguardando troca de senha':'Ativo');
    line.append(name,button(user.active?'Suspender':'Liberar',async()=>{
      try{await request('cashier-update',{id:user.id,mode:user.active?'suspend':'release'});await loadOperators()}
      catch(error){operatorStatus(error.message)}
    }),button('Redefinir senha',async()=>{
      const password=prompt('Nova senha temporária de pelo menos 12 caracteres');
      if(!password)return;
      try{await request('cashier-update',{id:user.id,mode:'reset',password});await loadOperators();operatorStatus('Senha temporária atualizada.')}
      catch(error){operatorStatus(error.message)}
    }));
    list.append(line);
  }
}
$('operatorForm').onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget;const submit=form.querySelector('button');submit.disabled=true;
  try{await request('cashier-create',Object.fromEntries(new FormData(form)));form.reset();operatorStatus('Operador criado. Envie a senha temporária por um canal privado.');await loadOperators()}
  catch(error){operatorStatus(error.message);submit.disabled=false}
};
load().then(()=>{if(snapshot.owner)return loadOperators();}).catch(error=>report(error.message));
