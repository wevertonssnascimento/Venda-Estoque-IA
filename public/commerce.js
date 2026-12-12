const commerceProfiles={
  geral:{name:'Comércio geral',categories:['Alimentos','Limpeza','Utilidades'],days:7},
  supermercado:{name:'Supermercado',categories:['Mercearia','Hortifrúti','Padaria','Frios e laticínios','Bebidas','Congelados','Limpeza','Higiene'],days:7},
  mercearia:{name:'Mercearia',categories:['Grãos e cereais','Enlatados','Bebidas','Biscoitos','Temperos','Limpeza'],days:7},
  acougue:{name:'Açougue',categories:['Bovinos','Suínos','Aves','Embutidos','Congelados','Temperados'],days:3},
  materiais:{name:'Loja de materiais diversos',categories:['Ferragens','Hidráulica','Elétrica','Tintas','Ferramentas','Acabamentos','Utilidades'],days:7},
  deposito:{name:'Depósito ou distribuidora',categories:['Embalagens','Matéria-prima','Insumos','Expedição','Itens para revenda'],days:14}
};
const commerceProfile=value=>Object.hasOwn(commerceProfiles,value)?commerceProfiles[value]:commerceProfiles.geral;
const barcodeValue=value=>String(value??'').trim();
const lotCodeValue=value=>String(value??'').trim();
function validLotDate(value) {
  if (typeof value!=='string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const time=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10)===value;
}
function updateProductLots(product,movement) {
  if (!product.trackLots) return [];
  const code=lotCodeValue(movement.lotCode);
  const expiry=movement.lotExpiry||'';
  const lots=product.lots||[];
  if (movement.type==='purchase') {
    if (!code || code.length>64) throw Error('Informe o lote de '+product.name+' para registrar a entrada.');
    if (expiry && !validLotDate(expiry)) throw Error('Confira a validade do lote de '+product.name+'.');
    const existing=lots.find(lot=>lot.code.toLowerCase()===code.toLowerCase() && lot.expiry===expiry);
    if (existing) existing.qty=roundedQty(existing.qty+movement.qty);
    else lots.push({code,expiry,qty:movement.qty});
    product.lots=lots;
    return [{code,expiry,qty:movement.qty}];
  }
  const todayDate=movement.date>today()?movement.date:today();
  const eligible=lots.filter(lot=>(movement.type!=='sale' || !lot.expiry || lot.expiry>=todayDate) && (movement.type!=='loss' || !code || lot.code.toLowerCase()===code.toLowerCase() && (!expiry || lot.expiry===expiry)));
  eligible.sort((a,b)=>(a.expiry||'9999-12-31').localeCompare(b.expiry||'9999-12-31'));
  let remaining=movement.qty;
  const available=roundedQty(eligible.reduce((sum,lot)=>sum+lot.qty,0));
  if (remaining>available) throw Error('Saldo liberado para '+(movement.type==='sale'?'venda':'baixa')+' insuficiente. Disponível: '+showQty(available,product.unit)+'.');
  const allocations=[];
  for (const lot of eligible) {
    if (!remaining) break;
    const qty=Math.min(remaining,lot.qty);
    lot.qty=roundedQty(lot.qty-qty);
    remaining=roundedQty(remaining-qty);
    allocations.push({code:lot.code,expiry:lot.expiry,qty});
  }
  product.lots=lots.filter(lot=>lot.qty>0);
  return allocations;
}
function lotAlerts(products,alertDays,date) {
  const limit=new Date(date+'T00:00:00Z');
  limit.setUTCDate(limit.getUTCDate()+alertDays);
  const end=limit.toISOString().slice(0,10);
  return products.flatMap(product=>(product.lots||[]).filter(lot=>lot.qty>0&&lot.expiry&&lot.expiry<=end)
    .map(lot=>({product,lot,expired:lot.expiry<date}))).sort((a,b)=>a.lot.expiry.localeCompare(b.lot.expiry));
}
function renderCommerce(state) {
  const get=id=>document.getElementById(id);
  const profile=commerceProfile(state.commerce?.profile);
  const days=state.commerce?.alertDays??profile.days;
  const form=get('commerceForm');
  form.elements.profile.value=state.commerce?.profile||'geral';
  form.elements.alertDays.value=days;
  const catalog=get('categoryHints');
  const categories=[...new Set([...profile.categories,...state.products.map(p=>p.category).filter(Boolean)])];
  catalog.replaceChildren(...categories.map(name=>new Option(name,name)));
  const alerts=lotAlerts(state.products,days,today());
  const list=get('lotAlerts');
  list.replaceChildren();
  if (!alerts.length) {
    list.textContent='Nenhum lote vencido ou próximo da validade.';
    return;
  }
  for (const {product,lot,expired} of alerts) {
    const link=document.createElement('button');
    link.type='button';
    link.className='secondary';
    link.dataset.lotProduct=product.id;
    link.textContent=(expired?'Vencido':'A vencer')+' · '+product.name+' · Lote '+lot.code+' · '+lot.expiry.split('-').reverse().join('/')+' · '+showQty(lot.qty,product.unit);
    list.append(link);
  }
}
function commerceActions(state,date) {
  const days=state.commerce?.alertDays??commerceProfile(state.commerce?.profile).days;
  const expiry=lotAlerts(state.products,days,date);
  return [
    {name:'Retirar lotes vencidos',items:expiry.filter(x=>x.expired).map(({product,lot})=>({product,lot,label:'Lote '+lot.code+' · '+showQty(lot.qty,product.unit)}))},
    {name:'Repor produtos zerados',items:state.products.filter(p=>p.qty===0).map(product=>({product,label:'Sem saldo · mínimo '+showQty(product.min,product.unit)}))},
    {name:'Conferir lotes a vencer',items:expiry.filter(x=>!x.expired).map(({product,lot})=>({product,lot,label:'Vence em '+lot.expiry.split('-').reverse().join('/')}))},
    {name:'Repor estoque abaixo do mínimo',items:state.products.filter(p=>p.qty>0 && p.qty<=p.min).map(product=>({product,label:showQty(product.qty,product.unit)+' · mínimo '+showQty(product.min,product.unit)}))},
    {name:'Revisar preço de venda',items:state.products.filter(p=>p.price<p.cost).map(product=>({product,label:'Venda '+money(product.price)+' · custo '+money(product.cost)}))}
  ].filter(group=>group.items.length);
}
function renderCommerceActions(state) {
  const container=document.getElementById('commerceActions');
  const groups=commerceActions(state,today());
  container.replaceChildren();
  if(!groups.length){
    container.textContent='Nenhuma ação pendente com os dados atuais.';
    return;
  }
  for(const group of groups){
    const details=document.createElement('details');
    details.open=true;
    const heading=document.createElement('summary');
    heading.textContent=group.name+' ('+group.items.length+')';
    details.append(heading);
    for(const item of group.items){
      const button=document.createElement('button');
      button.type='button';
      button.className='secondary';
      button.dataset.actionProduct=item.product.id;
      if(item.lot){
        button.dataset.actionLot=item.lot.code;
        button.dataset.actionExpiry=item.lot.expiry;
      }
      button.textContent=item.product.name+' · '+item.label;
      details.append(button);
    }
    container.append(details);
  }
}

function syncUnits(custom) {
  for(const key of Object.keys(units))if(!Object.hasOwn(defaultUnits,key))delete units[key];
  for(const key of Object.keys(spokenUnits))if(!Object.hasOwn(defaultSpokenUnits,key))delete spokenUnits[key];
  for(const {code,name} of custom||[]){
    units[code]=name;
    for(const word of [code,name].map(v=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase())){
      if(!Object.hasOwn(spokenUnits,word))spokenUnits[word]=code;
    }
  }
}
function renderCustomUnits(state){
  const custom=state.customUnits||[];
  syncUnits(custom);
  const selector=document.querySelector('#productForm [name=unit]');
  const old=selector.value;
  selector.replaceChildren(...Object.entries(units).map(([code,name])=>new Option(code+' — '+name,code)));
  if(Object.hasOwn(units,old))selector.value=old;
  const list=document.getElementById('customUnitsList');
  list.replaceChildren();
  for(const {code,name} of custom){
    const row=document.createElement('div');
    const label=document.createElement('strong');label.textContent=code+' — '+name;
    const remove=document.createElement('button');remove.type='button';remove.className='secondary';remove.dataset.removeUnit=code;
    remove.textContent='Remover';
    remove.disabled=state.products.some(item=>item.unit===code)||state.moves.some(item=>item.unit===code);
    row.append(label,' ',remove);list.append(row);
  }
}
