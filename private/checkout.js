import {prepareStock} from './stock.js';
import {configuredFiscalIssuer} from '../public/fiscal-issuers.js';

const methods=new Set(['dinheiro','pix','credito','debito','outro','misto']);
const idPattern=/^[\w-]{1,96}$/;
const roundQty=qty=>Math.round(qty*1e6)/1e6;
const cents=value=>Math.round((value+Number.EPSILON*Math.max(1,Math.abs(value)))*100);
const checkoutDay=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
const eligibleLots=(p,date)=>(p.lots||[]).filter(lot=>!lot.expiry||lot.expiry>=date);
const sellable=(p,date)=>p.trackLots?roundQty(eligibleLots(p,date).reduce((sum,lot)=>sum+lot.qty,0)):p.qty;

export function buildCheckout(data,cart,payment,actor,date) {
  if (!Array.isArray(cart)||cart.length<1||cart.length>100||!methods.has(payment?.method)) throw Error('Confira o carrinho e a forma de pagamento.');
  const products=new Map(data.products.map(p=>[p.id,p]));
  const ids=new Set();
  const lines=[];
  const moves=[];
  for(const item of cart){
    const product=products.get(item?.id);
    const qty=item?.qty;
    if (!product || ids.has(product.id) || !Number.isFinite(qty) || qty<=0 || roundQty(qty)!==qty) throw Error('Confira os produtos e quantidades do carrinho.');
    if(qty>sellable(product,date)) throw Error('Saldo disponível insuficiente para '+product.name+'.');
    ids.add(product.id);
    const lotAllocations=[];
    if(product.trackLots){
      let pending=qty;
      const eligible=eligibleLots(product,date).sort((a,b)=>(a.expiry||'9999-12-31').localeCompare(b.expiry||'9999-12-31'));
      for(const lot of eligible){
        if(!pending)break;
        const take=Math.min(pending,lot.qty);
        lot.qty=roundQty(lot.qty-take);
        pending=roundQty(pending-take);
        lotAllocations.push({code:lot.code,expiry:lot.expiry,qty:take});
      }
      product.lots=product.lots.filter(lot=>lot.qty>0);
    }
    product.qty=roundQty(product.qty-qty);
    const total=cents(qty*product.price);
    if(!Number.isSafeInteger(total)||total<0)throw Error('Total da venda inválido.');
    lines.push({id:product.id,name:product.name,sku:product.sku,unit:product.unit,qty,price:product.price,total});
    moves.push({id:product.id,type:'sale',qty,price:product.price,fee:0,cost:product.cost,date,name:product.name,
      sku:product.sku,unit:product.unit,lotAllocations,lineTotal:total/100,tillSaleId:actor.saleId,uid:crypto.randomUUID()});
  }
  const gross=lines.reduce((sum,line)=>sum+line.total,0);
  if(!Number.isSafeInteger(gross))throw Error('Total da venda inválido.');
  const discountSpec=payment.discount||{type:'none',value:0};
  if(!['none','amount','percent'].includes(discountSpec.type)||!Number.isSafeInteger(discountSpec.value)||discountSpec.value<0
      ||(discountSpec.type==='percent'&&discountSpec.value>10000))throw Error('Confira o desconto.');
  const discount=discountSpec.type==='percent'?Math.round(gross*(discountSpec.value/10000)):discountSpec.type==='amount'?discountSpec.value:0;
  if(discount>gross)throw Error('O desconto ultrapassa o subtotal.');
  const total=gross-discount;
  let grossAcc=0,netAcc=0;
  lines.forEach((line,index)=>{
    const nextGross=grossAcc+line.total;
    const nextNet=gross?Math.round(nextGross/gross*total):0;
    line.total=nextNet-netAcc;
    moves[index].lineTotal=line.total/100;
    grossAcc=nextGross;netAcc=nextNet;
  });
  const payments=payment.method==='misto'?payment.parts:[{method:payment.method,amount:total}];
  if(!Array.isArray(payments)||payments.length!==(payment.method==='misto'?2:1)
    || payments.some(part=>!part||!methods.has(part.method)||part.method==='misto'||!Number.isSafeInteger(part.amount)
      ||part.amount<0||payment.method==='misto'&&part.amount===0)
    || new Set(payments.map(part=>part.method)).size!==payments.length
    || payments.reduce((sum,part)=>sum+part.amount,0)!==total) throw Error('Confira a divisão do pagamento.');
  const cashPart=payments.find(part=>part.method==='dinheiro');
  const receivedCash=cashPart?payment.received:0;
  if(!Number.isSafeInteger(receivedCash)||receivedCash<(cashPart?.amount??0))throw Error('Confira o valor recebido em dinheiro.');
  const change=receivedCash-(cashPart?.amount??0);
  if(!Number.isSafeInteger(total+change))throw Error('Valor recebido inválido.');
  const sale={shopName:typeof data.brand?.name==='string'?data.brand.name.slice(0,80):'',id:actor.saleId,actorId:actor.id,operator:actor.operator,date,createdAt:new Date().toISOString(),
    method:payment.method,gross,discount,total,received:total+change,change,payments:payments.map(({method,amount})=>({method,amount})),lines};
  data.moves.push(...moves);
  data.tillSales=[...(data.tillSales||[]),sale];
  return sale;
}
const view=(row,user,date)=>{
  const data=row?.data||{products:[],tillSales:[]};
  return {shopName:typeof data.brand?.name==='string'?data.brand.name.slice(0,80):'',fiscalPrepared:Boolean(data.fiscal?.uf),manualFiscalIssuer:configuredFiscalIssuer(data.fiscal),revision:row?.revision??0,date,actor:user.id,owner:!user.owner_id,operator:user.operator_name||'Proprietário',
    products:data.products.map(p=>({id:p.id,name:p.name,sku:p.sku,unit:p.unit,barcode:p.barcode||'',internalBarcode:p.internalBarcode||'',price:p.price,qty:sellable(p,date)})),
    sales:(data.tillSales||[]).filter(sale=>sale.date===date&&(!user.owner_id||sale.actorId===user.id)).reverse()};
};
export async function checkout(sql,req,res,user,session,body){
  const tenant=user.owner_id||user.id;
  const date=checkoutDay();
  const [row]=await sql`SELECT revision,data,catalog,last_sku FROM estoque_inventory WHERE user_id=${tenant}`;
  if(req.method==='GET')return res.json(view(row,user,date));
  if(req.method!=='POST')return res.status(405).end();
  if(typeof body.saleId!=='string'||!idPattern.test(body.saleId))return res.status(400).json({error:'Identificador de venda inválido.'});
  const existing=row?.data?.tillSales?.find(sale=>sale.id===body.saleId);
  if(existing){
    if(existing.actorId!==user.id)return res.status(409).json({error:'Identificador de venda indisponível.'});
    return res.json({sale:existing,...view(row,user,date)});
  }
  if(!row || row.revision!==body.revision)return res.status(409).json({error:'O estoque mudou. Atualize os produtos e confira o carrinho.'});
  let sale,next;
  try{
    const draft=structuredClone(row.data);
    sale=buildCheckout(draft,body.cart,body.payment,{saleId:body.saleId,id:user.id,operator:user.operator_name||'Proprietário'},date);
    next=prepareStock(draft,{catalog:row.catalog,last:Number(row.last_sku)},false);
  }catch(error){return res.status(400).json({error:error.message})}
  const written=await sql`
    UPDATE estoque_inventory AS stock SET revision=stock.revision+1,data=${JSON.stringify(next.state)}::jsonb
    FROM estoque_users actor JOIN estoque_sessions s ON s.user_id=actor.id
      JOIN estoque_users owner ON owner.id=coalesce(actor.owner_id,actor.id)
    WHERE stock.user_id=${tenant} AND stock.revision=${row.revision} AND owner.id=stock.user_id AND owner.active
      AND actor.id=${user.id} AND actor.active AND NOT actor.must_change_password
      AND s.token=${session} AND s.expires_at>now()
    RETURNING stock.revision`;
  if(!written.length)return res.status(409).json({error:'A sessão ou o estoque mudou. Confira o carrinho ao atualizar.'});
  return res.json({sale,...view({revision:written[0].revision,data:next.state},user,date)});
}
