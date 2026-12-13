const defaultUnits = {UN:'Unidade', KG:'Quilograma', G:'Grama', L:'Litro', ML:'Mililitro', M:'Metro', 'M²':'Metro quadrado', CX:'Caixa', PCT:'Pacote', DZ:'Dúzia', PAR:'Par', KIT:'Kit', FD:'Fardo', SC:'Saco', BD:'Balde', RL:'Rolo', BR:'Barra', CH:'Chapa', 'M³':'Metro cúbico', T:'Tonelada', PL:'Palete'};
const defaultSpokenUnits = {
  unidade:'UN', unidades:'UN', un:'UN', quilo:'KG', quilos:'KG', quilograma:'KG',
  quilogramas:'KG', kg:'KG', grama:'G', gramas:'G', g:'G', litro:'L', litros:'L',
  l:'L', mililitro:'ML', mililitros:'ML', ml:'ML', metro:'M', metros:'M', m:'M',
  'metro quadrado':'M²', 'metros quadrados':'M²', 'm²':'M²', caixa:'CX', caixas:'CX',
  cx:'CX', pacote:'PCT', pacotes:'PCT', pct:'PCT', duzia:'DZ', duzias:'DZ', dz:'DZ',
  par:'PAR', pares:'PAR', kit:'KIT', kits:'KIT', fardo:'FD', fardos:'FD', fd:'FD', saco:'SC', sacos:'SC', sc:'SC', balde:'BD', bd:'BD', rolo:'RL', rl:'RL', barra:'BR', br:'BR', chapa:'CH', ch:'CH', 'metro cubico':'M³', 'metros cubicos':'M³', m3:'M³', 'm³':'M³', tonelada:'T', toneladas:'T', t:'T', palete:'PL', paletes:'PL', pallet:'PL', pl:'PL'
};
const units={...defaultUnits};
const spokenUnits=Object.assign(Object.create(null),defaultSpokenUnits);
const words = {zero:0, meio:.5, meia:.5, um:1, uma:1, dois:2, duas:2, tres:3, quatro:4, cinco:5,
  seis:6, sete:7, oito:8, nove:9, dez:10, onze:11, doze:12, treze:13, quatorze:14, quinze:15,
  dezesseis:16, dezessete:17, dezoito:18, dezenove:19, vinte:20, trinta:30, quarenta:40,
  cinquenta:50, sessenta:60, setenta:70, oitenta:80, noventa:90, cem:100};
const numberPattern = '(?:\\d+(?:[,.]\\d+)?|' + Object.keys(words).join('|') + ')(?: e (?:meio|meia|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove))?';
const unitPattern = ()=>Object.keys(spokenUnits).sort((a,b)=>b.length-a.length).map(unit=>unit.replace(/[.*+?^${}()|[\]\\]/g,'\\const unitPattern = Object.keys(spokenUnits).sort((a,b)=>b.length-a.length).join('|');')).join('|');
function speechNumber(text) {
  return text.split(' e ').reduce((total, part)=>total+(words[part] ?? Number(part.replace(',','.'))),0);
}
function parseRegistration(raw) {
  const parts = raw.trim().replace(/^(?:cadastrar|cadastre|adicionar|adicione|novo produto)\s+(?:produto\s+)?/i,'').split(/,(?!\d)/);
  const result = {name:parts.shift().trim(), qty:0};
  const price = result.name.match(new RegExp('\\s+por (?:r\\$\\s*)?('+numberPattern+')(?: reais?)?$','i'));
  if (price) {
    result.price = speechNumber(norm(price[1]));
    result.name = result.name.slice(0,price.index);
  }
  for (const part of parts) {
    const segment = norm(part).trim().replace(/^e /,'');
    const value = segment.match(new RegExp('^(preco(?: de venda)?|venda|custo|estoque(?: inicial)?|quantidade) (?:de |r\\$\\s*)?('+numberPattern+')(?=\\s|$)'));
    if (value) {
      const field = value[1].startsWith('estoque') || value[1]==='quantidade' ? 'qty' : value[1]==='custo' ? 'cost' : 'price';
      result[field] = speechNumber(value[2]);
      const unit = segment.slice(value[0].length).trim();
      if (field==='qty' && spokenUnits[unit] && !result.unit) result.unit=spokenUnits[unit];
      continue;
    }
    const unit = segment.replace(/^unidade (?:de medida )?/,'');
    if (spokenUnits[unit]) result.unit=spokenUnits[unit];
  }
  return result;
}
function parseMovement(raw) {
  const match = raw.match(new RegExp('^(vendi|venda|vendemos|saiu|saida|comprei|compra|recebi|repor|entrada|chegou|chegaram|perdi|perda|avaria|quebrou|vencido) ('+numberPattern+')(?=\\s|$)\\s*'));
  if (!match) return null;
  let query = raw.slice(match[0].length);
  const unit = query.match(new RegExp('^('+unitPattern()+')(?=\\s|$)\\s*(?:de\\s+)?'));
  if (unit) query = query.slice(unit[0].length);
  const supplierMatch=query.match(new RegExp('\\s+(?:(?:do|da|de)\\s+fornecedor|fornecedor|fornecedora)\\s*:?\\s+(.*?)(?=\\s+(?:por|a)\\s+(?:r\\$\\s*)?'+numberPattern+'(?=\\s|$)|\\s+(?:hoje|ontem)$|$)'));
  const supplier = supplierMatch?.[1].trim() ?? '';
  if (supplierMatch) query = query.replace(supplierMatch[0],'');
  const price = query.match(new RegExp('\\s+(?:por|a) (?:r\\$\\s*)?('+numberPattern+')(?=\\s|$)'));
  query = (price ? query.slice(0,price.index) : query).replace(/\b(?:hoje|ontem)$/,'').trim();
  return {query, supplier, unit:unit && spokenUnits[unit[1]], qty:speechNumber(match[2]), price:price ? speechNumber(price[1]) : null,
    type:/^(vendi|venda|vendemos|saiu|saida)$/.test(match[1]) ? 'sale' : /^(perdi|perda|avaria|quebrou|vencido)$/.test(match[1]) ? 'loss' : 'purchase'};
}
function convertQuantity(qty, source, target) {
  if (!source || source===target) return qty;
  const scale = {G:['massa',1], KG:['massa',1000], T:['massa',1000000], 'M³':['volume',1000000], ML:['volume',1], L:['volume',1000]};
  if (scale[source] && scale[target] && scale[source][0]===scale[target][0]) return qty*scale[source][1]/scale[target][1];
  return null;
}
const roundedQty = qty => Math.round(qty*1000000)/1000000;
const showQty = (qty, unit) => Number(qty).toLocaleString('pt-BR',{maximumFractionDigits:6})+' '+(Object.hasOwn(units,unit)?unit:'UN');
function findSimilar(query,products) {
  const tokens=text=>norm(text).split(/[^a-z0-9]+/).filter(Boolean).map(word=>word.length>3?word.replace(/s$/,''):word);
  const distance=(a,b)=>{
    let row=Array.from({length:b.length+1},(_,i)=>i);
    for(let i=1;i<=a.length;i++){
      const next=[i];
      for(let j=1;j<=b.length;j++) next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]!==b[j-1]));
      row=next;
    }
    return row[b.length];
  };
  const exact=norm(query).trim();
  const search=tokens(exact);
  return products.map(product=>{
    const terms=tokens([product.name,product.sku,product.aliases,product.category].join(' '));
    const score=search.reduce((sum,word)=>sum+Math.max(0,...terms.map(term=>term===word?3:word.length>=4&&term.length>=4&&distance(word,term)<=1?1:0)),0);
    return {product,score:score+(exact&&(exact===norm(product.barcode)||exact===norm(product.internalBarcode))?200:exact===norm(product.sku)||exact===norm(product.name)?100:0)};
  }).filter(item=>item.score>0).sort((a,b)=>b.score-a.score).map(item=>item.product);
}
function applyMovement(next,product,movement) {
  const cost=product.cost;
  const lotAllocations=typeof updateProductLots==='function'?updateProductLots(product,movement):[];
  if (movement.type==='purchase') {
    product.cost=(product.qty*product.cost+movement.qty*movement.price+movement.fee)/(product.qty+movement.qty);
    product.qty=roundedQty(product.qty+movement.qty);
  } else {
    product.qty=roundedQty(product.qty-movement.qty);
  }
  next.moves.push({...movement,lotAllocations,supplier:movement.type==='purchase'?(movement.supplier||'').trim():'',
    uid:crypto.randomUUID(),name:product.name,sku:product.sku,unit:product.unit,cost});
}
