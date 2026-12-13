const $=id=>document.getElementById(id);
const cash=value=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value/100);
const qtyFormat=value=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:6}).format(value);
const getCents=value=>Math.round((value+Number.EPSILON*Math.max(1,Math.abs(value)))*100);
const paymentLabels={dinheiro:'Dinheiro',pix:'Pix',credito:'Crédito',debito:'Débito',outro:'Outro',misto:'Pagamento dividido'};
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
  const gross=[...cart].reduce((sum,[id,qty])=>sum+getCents((find(id)?.price||0)*qty),0);
  const type=payment.elements.discountType.value;
  const value=type==='none'?0:getCents(Number(payment.elements.discountValue.value));
  $('discountField').hidden=type==='none';
  const discount=type==='percent'?Math.round(gross*(value/10000)):value;
  const total=Math.max(0,gross-discount);
  $('cashierGross').textContent=cash(gross);
  $('cashierTotal').textContent=cash(total);
  const method=payment.elements.method.value,split=method==='misto';
  $('splitPayment').hidden=!split;
  const firstAmount=getCents(Number(payment.elements.firstAmount.value));
  const remainder=total-firstAmount;
  const parts=split?[{method:payment.elements.firstMethod.value,amount:firstAmount},{method:payment.elements.secondMethod.value,amount:remainder}]:null;
  $('splitRemaining').textContent=split&&remainder>=0?'Saldo para a segunda forma '+cash(remainder):'';
  const cashAmount=split?parts.find(part=>part.method==='dinheiro')?.amount:method==='dinheiro'?total:undefined;
  const hasCash=cashAmount!==undefined;
  $('cashReceived').hidden=!hasCash;
  const received=getCents(Number(payment.elements.received.value));
  $('cashChange').textContent=hasCash&&payment.elements.received.value!==''?(received>=cashAmount?'Troco '+cash(received-cashAmount):'Faltam '+cash(cashAmount-received)):'';
  const valid=discount>=0 && discount<=gross && (type!=='percent'||value<=10000) &&
    (!split || firstAmount>0 && remainder>0 && parts[0].method!==parts[1].method);
  $('completeSale').disabled=saving||!valid||!cart.size||[...cart].some(([id,qty])=>!find(id)||qty>find(id).qty||!qty);
  refreshParkedCart();
  return {method,parts,received,hasCash,cashAmount,valid,discount:{type,value}};
}
const parkKey=()=>snapshot?.actor?'venda-estoque-carrinho:'+snapshot.actor:'';
function getParkedCart(){
  try{return JSON.parse(localStorage.getItem(parkKey())||'null')}catch{return null}
}
function refreshParkedCart(){
  const waiting=Boolean(parkKey()&&getParkedCart());
  $('parkCart').disabled=saving||!cart.size||waiting;
  $('resumeCart').disabled=saving||Boolean(cart.size)||!waiting;
  $('discardParked').disabled=saving||!waiting;
}
$('parkCart').onclick=()=>{
  try{
    const key=parkKey();
    if(!key||!cart.size||getParkedCart())return;
    localStorage.setItem(key,JSON.stringify({items:[...cart],fields:Object.fromEntries(new FormData(payment))}));
    cart.clear();payment.reset();saleId=crypto.randomUUID();drawCart();report('Carrinho em espera neste navegador.');
  }catch{report('Este navegador não conseguiu guardar o carrinho.')}
};
$('resumeCart').onclick=()=>{
  try{
    const waiting=getParkedCart();if(!waiting||cart.size)return;
    localStorage.removeItem(parkKey());
    for(const [id,qty] of waiting.items)cart.set(id,qty);
    for(const [field,value] of Object.entries(waiting.fields))if(payment.elements[field])payment.elements[field].value=value;
    saleId=crypto.randomUUID();drawCart();report('Carrinho retomado. Confira os preços e o estoque.');
  }catch{report('Não foi possível retomar o carrinho.')}
};
$('discardParked').onclick=()=>{
  if(!getParkedCart()||!confirm('Descartar o carrinho em espera?'))return;
  try{localStorage.removeItem(parkKey());refreshParkedCart();report('Carrinho em espera descartado.')}
  catch{report('Não foi possível descartar o carrinho.')}
};
document.addEventListener('keydown',event=>{
  if(!snapshot||saving||$('receipt').open||$('cashierScanner').open||event.altKey||event.ctrlKey||event.metaKey)return;
  if(event.key==='F2'){event.preventDefault();$('itemSearch').elements.query.focus()}
  if(event.key==='F4'){event.preventDefault();payment.elements.method.focus()}
  if(event.key==='F8'&&!$('completeSale').disabled){event.preventDefault();payment.requestSubmit()}
});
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
  itemSearch.reset();clearItemResults();itemInput.focus();report('');
}
const itemSearch=$('itemSearch'),itemInput=itemSearch.elements.query,itemResults=$('itemResults'),itemFeedback=$('itemFeedback');
let suggestions=[], highlighted=-1;
function clearItemResults(){
  suggestions=[];highlighted=-1;
  itemResults.replaceChildren();itemResults.hidden=true;
  itemInput.setAttribute('aria-expanded','false');itemInput.removeAttribute('aria-activedescendant');
  itemFeedback.textContent='';
}
function highlightItem(index){
  highlighted=index;
  for(const [i,row] of [...itemResults.children].entries())row.setAttribute('aria-selected',String(i===index));
  const active=itemResults.children[index];
  if(active){itemInput.setAttribute('aria-activedescendant',active.id);active.scrollIntoView({block:'nearest'})}
  else itemInput.removeAttribute('aria-activedescendant');
}
function showItemResults(){
  clearItemResults();
  const query=itemInput.value.trim();
  if(!snapshot||saving||!query)return;
  suggestions=findCashierProducts(snapshot.products,query);
  if(!suggestions.length){itemFeedback.textContent='Nenhum produto disponível com essa busca.';return}
  itemFeedback.textContent=suggestions.length+' sugestões disponíveis.';
  const rows=suggestions.map((product,index)=>{
    const row=document.createElement('div');row.id='cashier-option-'+index;row.setAttribute('role','option');row.setAttribute('aria-selected','false');
    const name=document.createElement('strong');name.textContent=product.name;
    const details=document.createElement('span');details.textContent=product.sku+' · '+qtyFormat(product.qty)+' '+product.unit+' disponíveis · '+cash(getCents(product.price));
    row.append(name,details);
    row.onmousedown=event=>event.preventDefault();
    row.onclick=()=>addProduct(product);
    return row;
  });
  itemResults.replaceChildren(...rows);itemResults.hidden=false;
  itemInput.setAttribute('aria-expanded','true');
}
itemInput.addEventListener('input',showItemResults);
itemInput.addEventListener('focus',()=>{if(itemInput.value.trim()&&itemResults.hidden)showItemResults()});
itemInput.addEventListener('keydown',event=>{
  if(event.key==='Escape'){clearItemResults();return}
  if(!['ArrowDown','ArrowUp'].includes(event.key))return;
  if(itemResults.hidden)showItemResults();
  if(!suggestions.length)return;
  event.preventDefault();
  const next=event.key==='ArrowDown'?Math.min(highlighted+1,suggestions.length-1):highlighted<0?suggestions.length-1:Math.max(0,highlighted-1);
  highlightItem(next);
});
document.addEventListener('focusin',event=>{if(!itemSearch.contains(event.target))clearItemResults()});
document.addEventListener('click',event=>{if(!itemSearch.contains(event.target))clearItemResults()});
itemSearch.onsubmit=event=>{
  event.preventDefault();
  if(!snapshot||saving)return;
  const value=itemInput.value.trim();
  if(!value)return;
  const exact=barcodeProduct(snapshot.products,value)||snapshot.products.find(p=>p.sku.toLowerCase()===value.toLowerCase());
  if(exact){clearItemResults();return addProduct(exact)}
  if(highlighted>=0&&suggestions[highlighted])return addProduct(suggestions[highlighted]);
  showItemResults();
  if(suggestions.length===1)return addProduct(suggestions[0]);
};
const scanner=$('cashierScanner'),camera=$('cashierCamera'),scanStatus=$('cashierScanStatus');
let scanRun=0,scanTimer;
function stopCashierCamera(){
  scanRun++;
  clearTimeout(scanTimer);
  camera.srcObject?.getTracks().forEach(track=>track.stop());
  camera.srcObject=null;
  camera.hidden=true;
}
scanner.addEventListener('close',stopCashierCamera);
window.addEventListener('pagehide',stopCashierCamera);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&scanner.open){stopCashierCamera();scanner.close()}
});
$('openCashierScanner').onclick=async()=>{
  if(!snapshot||saving||scanner.open)return;
  const run=++scanRun;
  scanner.showModal();
  scanStatus.textContent='Abrindo a câmera…';
  try{
    const zxing=window.ZXing;
    if(!zxing||!navigator.mediaDevices?.getUserMedia)throw Error('Scanner indisponível');
    const reader=new zxing.MultiFormatReader();
    const formats=['EAN_13','EAN_8','UPC_A','UPC_E','ITF','CODE_128'].map(name=>zxing.BarcodeFormat[name]);
    reader.setHints(new Map([[zxing.DecodeHintType.POSSIBLE_FORMATS,formats]]));
    const canvas=document.createElement('canvas'),context=canvas.getContext('2d',{willReadFrequently:true});
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(run!==scanRun||!scanner.open){stream.getTracks().forEach(track=>track.stop());return}
    camera.srcObject=stream;
    camera.hidden=false;
    await camera.play();
    if(run!==scanRun||!scanner.open)return;
    scanStatus.textContent='Aponte para o código de barras do produto.';
    function scan(){
      if(run!==scanRun||!scanner.open)return;
      try{
        if(camera.readyState>=2&&camera.videoWidth&&camera.videoHeight){
          const scale=Math.min(1,900/Math.max(camera.videoWidth,camera.videoHeight));
          canvas.width=Math.max(1,Math.round(camera.videoWidth*scale));
          canvas.height=Math.max(1,Math.round(camera.videoHeight*scale));
          context.drawImage(camera,0,0,canvas.width,canvas.height);
          const code=readRetailBarcode(context.getImageData(0,0,canvas.width,canvas.height),zxing,reader);
          if(code){
            stopCashierCamera();
            const product=barcodeProduct(snapshot.products,code);
            if(!product){scanStatus.textContent='Código '+code+' não encontrado no catálogo do caixa.';return}
            scanner.close();
            addProduct(product);
            return;
          }
        }
        scanTimer=setTimeout(scan,180);
      }catch{
        stopCashierCamera();
        scanStatus.textContent='Falha na leitura. Feche a câmera e tente novamente ou digite o código.';
      }
    }
    scan();
  }catch{
    if(run!==scanRun||!scanner.open)return;
    stopCashierCamera();
    scanStatus.textContent='Câmera indisponível. Confira a permissão do navegador ou digite o código no campo de busca.';
  }
};
function drawSales(){
  const sales=snapshot.sales;
  $('dailyCashier').textContent=sales.length+' vendas · '+cash(sales.reduce((sum,s)=>sum+s.total,0));
  const summary=$('paymentsSummary');summary.replaceChildren();
  const payments=sales.flatMap(s=>s.payments||[{method:s.method,amount:s.total}]);
  for(const [method,label] of Object.entries(paymentLabels)){
    const associated=payments.filter(p=>p.method===method);
    if(!associated.length)continue;
    const item=document.createElement('span');item.textContent=label+' '+cash(associated.reduce((sum,p)=>sum+p.amount,0));summary.append(item);
  }
  $('cashierSales').replaceChildren(...sales.map(s=>button((s.operator||'')+' · '+new Date(s.createdAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})+' · '+cash(s.total),()=>receipt(s))));
}
function receipt(sale){
  const content=$('receiptContent');content.replaceChildren();
  const append=(parent,tag,text)=>{const element=document.createElement(tag);element.textContent=text;parent.append(element);return element};
  append(content,'h3',sale.shopName||snapshot.shopName||'Venda Estoque IA');
  append(content,'p','Venda '+sale.id);
  append(content,'p',new Date(sale.createdAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' · '+sale.operator);
  const table=document.createElement('table');
  const head=document.createElement('thead'),header=document.createElement('tr');
  for(const name of ['Produto','Qtd.','Unitário','Total'])append(header,'th',name);
  head.append(header);table.append(head);
  const body=document.createElement('tbody');
  for(const line of sale.lines){
    const row=document.createElement('tr');
    append(row,'td',line.name+(line.sku?' · '+line.sku:''));
    append(row,'td',qtyFormat(line.qty)+' '+line.unit);
    append(row,'td',cash(getCents(line.price)));
    append(row,'td',cash(line.total));
    body.append(row);
  }
  table.append(body);content.append(table);
  const summary=document.createElement('dl');summary.className='receipt-totals';
  const add=(label,value)=>{append(summary,'dt',label);append(summary,'dd',cash(value))};
  add('Subtotal',sale.gross??sale.total);
  if(sale.discount)add('Desconto',sale.discount);
  add('Total',sale.total);
  for(const part of sale.payments||[{method:sale.method,amount:sale.total}])add(paymentLabels[part.method],part.amount);
  if((sale.payments||[{method:sale.method}]).some(part=>part.method==='dinheiro')){
    const cashPaid=(sale.payments||[{method:sale.method,amount:sale.total}]).find(part=>part.method==='dinheiro').amount;
    add('Dinheiro recebido',cashPaid+sale.change);add('Troco',sale.change);
  }
  content.append(summary);
  if(snapshot.manualFiscalIssuer){
    const issuer=snapshot.manualFiscalIssuer;
    const actions=append(content,'div','');
    actions.className='receipt-actions';
    append(actions,'p','Lance os itens e pagamentos no emissor externo. '+issuer.guidance);
    const link=append(actions,'a',issuer.linkLabel||'Abrir '+issuer.name);
    link.href=issuer.url;
    link.target='_blank';
    link.rel='noopener noreferrer';
  }else if(snapshot.fiscalPrepared)append(content,'p','Integração NFC-e pendente. Nenhuma nota foi emitida para esta venda.');
  if(!$('receipt').open)$('receipt').showModal();
}
$('printReceipt').onclick=()=>window.print();
$('closeReceipt').onclick=()=>$('receipt').close();
async function load(){
  snapshot=await request('checkout');
  if(document.activeElement===itemInput)showItemResults();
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
  const {method,parts,received,hasCash,cashAmount,valid,discount}=totals();
  if(!valid)return report('Confira o desconto e as formas de pagamento.');
  if(hasCash&&(payment.elements.received.value===''||received<cashAmount))return report('Informe o valor recebido em dinheiro.');
  const payload={revision:snapshot.revision,saleId,cart:[...cart].map(([id,qty])=>({id,qty})),payment:{method,parts,received,discount}};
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
