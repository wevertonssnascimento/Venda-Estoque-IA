import {validateCommerce,normalizeCommerceProduct,validateMovementLots} from './commerce.js';
import {validInvoiceAsset} from './invoice-files.js';

const units = new Set(['UN','KG','G','L','ML','M','M²','CX','PCT','DZ','PAR','KIT','FD','SC','BD','RL','BR','CH','M³','T','PL']);
const types = new Set(['sale','purchase','loss']);
const bounded = (value, length) => typeof value==='string' && value.length<=length;
const decimal = value => Number.isFinite(value) && value>=0 && value<=1e12;
const owns = (object, key) => Object.hasOwn(object,key);
const skuNumber = sku => Number(/^PRD-(\d{6,12})$/i.exec(sku)?.[1] || 0);
const validId = id => typeof id==='string' && /^[\w-]{1,96}$/.test(id) && id!=='__proto__';

function validateInvoices(invoices) {
  if (!Array.isArray(invoices)) throw Error('Registro de notas inválido.');
  const keys=new Set();
  for (const note of invoices) {
    if (!note || !/^\d{44}$/.test(note.key) || !bounded(note.supplier,180) || !note.supplier.trim()
      || !/^\d{4}-\d\d-\d\d$/.test(note.date) || !['xml','foto'].includes(note.source)
      || !Number.isInteger(note.items) || note.items<1 || note.items>500) throw Error('Nota fiscal inválida.');
    if (keys.has(note.key)) throw Error('Nota fiscal duplicada.');
    keys.add(note.key);
  }
  return invoices;
}

function validateCustomUnits(value) {
  if (value==null) return [];
  if (!Array.isArray(value)||value.length>100) throw Error('Use até 100 unidades personalizadas.');
  const available=new Set(units);
  return value.map(item=>{
    if (!item || typeof item.code!=='string' || !/^[A-Z][A-Z0-9]{1,9}$/.test(item.code) ||
        !bounded(item.name,60) || !item.name.trim() || available.has(item.code)) {
      throw Error('Unidade de medida inválida ou repetida.');
    }
    available.add(item.code);
    return {code:item.code,name:item.name.trim()};
  });
}

function validateTillSales(sales,availableUnits) {
  if (sales==null) return [];
  if (!Array.isArray(sales)) throw Error('Histórico de caixa inválido.');
  const saleIds=new Set();
  const money=value=>Number.isSafeInteger(value)&&value>=0;
  for (const sale of sales) {
    if (!sale || !validId(sale.id) || saleIds.has(sale.id) || !validId(sale.actorId)
      || !bounded(sale.operator,80) || !/^\d{4}-\d\d-\d\d$/.test(sale.date) || !bounded(sale.createdAt,40)
      || !['dinheiro','pix','credito','debito','outro','misto'].includes(sale.method)
      || ![sale.total,sale.received,sale.change].every(money) || sale.received-sale.total!==sale.change
      || !Array.isArray(sale.lines) || !sale.lines.length || sale.lines.length>100
      || !sale.lines.every(line=>line && validId(line.id) && bounded(line.name,180) && bounded(line.sku,96)
        && availableUnits.has(line.unit) && decimal(line.qty) && line.qty>0 && decimal(line.price) && money(line.total))
      || sale.lines.reduce((sum,line)=>sum+line.total,0)!==sale.total) throw Error('Venda de caixa inválida.');
    if (sale.payments!=null && (!Array.isArray(sale.payments) || sale.payments.length!==(sale.method==='misto'?2:1)
      || sale.payments.some(part=>!part||!['dinheiro','pix','credito','debito','outro'].includes(part.method)||!money(part.amount))
      || new Set(sale.payments.map(part=>part.method)).size!==sale.payments.length
      || sale.payments.reduce((sum,part)=>sum+part.amount,0)!==sale.total)) throw Error('Pagamentos do caixa inválidos.');
    if (sale.method==='misto' && !sale.payments) throw Error('Pagamento dividido incompleto.');
    if (sale.discount!=null&&(!money(sale.discount)||!money(sale.gross)||sale.gross-sale.discount!==sale.total)) {
      throw Error('Desconto de caixa inválido.');
    }
    saleIds.add(sale.id);
  }
  return sales;
}

function normalizeFiscalCnpj(input) {
  if(input==null||input==='')return '';
  if(typeof input!=='string'||input.length>24)throw Error('Confira o CNPJ do estabelecimento.');
  const cnpj=input.trim().toUpperCase().replace(/[.\/-]/g,'');
  if(!/^[A-Z0-9]{12}[0-9]{2}$/.test(cnpj)||/^(\d)\1{13}$/.test(cnpj))throw Error('Confira o CNPJ do estabelecimento.');
  const digit=base=>{
    const sum=[...base].reverse().reduce((total,ch,index)=>total+(ch.charCodeAt(0)-48)*(2+index%8),0);
    const remainder=sum%11;
    return remainder<2?0:11-remainder;
  };
  const base=cnpj.slice(0,12),first=digit(base);
  if(cnpj.slice(-2)!==String(first)+digit(base+first))throw Error('Confira os dígitos do CNPJ do estabelecimento.');
  return cnpj;
}
function fiscalProfile(input) {
  if(input==null)return undefined;
  const states=new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));
  if(!states.has(input.uf)||!['homologacao','producao'].includes(input.environment)||!bounded(input.issuer,100)){
    throw Error('Confira a UF, o ambiente e o nome do emissor.');
  }
  const cnpj=normalizeFiscalCnpj(input.cnpj);
  if(!bounded(input.legalName??'',140)||!bounded(input.stateRegistration??'',24))throw Error('Confira a razão social e a inscrição estadual.');
  const legalName=input.legalName?.trim(),stateRegistration=input.stateRegistration?.trim();
  return {uf:input.uf,environment:input.environment,issuer:input.issuer.trim(),...(cnpj?{cnpj}:{}),...(legalName?{legalName}:{}),...(stateRegistration?{stateRegistration}:{})};
}

export function prepareStock(input, current, importing) {
  if (!input || !Array.isArray(input.products) || !Array.isArray(input.moves)) throw Error('Dados de estoque inválidos.');
  const customUnits=validateCustomUnits(input.customUnits);
  const availableUnits=new Set([...units,...customUnits.map(item=>item.code)]);
  const catalog = Object.assign(Object.create(null),current.catalog);
  const used = new Set(Object.values(catalog).map(sku=>sku.toUpperCase()));
  const ids = new Set();
  const barcodes=new Set();
  let last = current.last;
  const products = input.products.map(p=>{
    if (!p || !validId(p.id) || ids.has(p.id) || !bounded(p.name,180) || !p.name.trim()
      || ![p.qty,p.min,p.cost,p.price].every(decimal)
      || !bounded(p.category ?? '',120) || !bounded(p.aliases ?? '',250)
      || (p.unit!=null && !availableUnits.has(p.unit))) throw Error('Produto inválido.');
    ids.add(p.id);
    if (importing && !owns(catalog,p.id) && bounded(p.sku,96) && p.sku.trim() &&
        !used.has(p.sku.trim().toUpperCase()) && (!skuNumber(p.sku.trim()) || skuNumber(p.sku.trim())>current.last)) {
      catalog[p.id]=p.sku.trim();
      used.add(catalog[p.id].toUpperCase());
      last=Math.max(last,skuNumber(catalog[p.id]));
    }
    return normalizeCommerceProduct({...p,name:p.name.trim(),unit:p.unit||'UN'},barcodes);
  });
  if (importing) {
    if (Number.isSafeInteger(input.lastSku) && input.lastSku>=0 && input.lastSku<1e12) last=Math.max(last,input.lastSku);
    for (const move of input.moves) {
      if (bounded(move?.sku,96)) last=Math.max(last,skuNumber(move.sku));
    }
  }
  for (const product of products) {
    if (!owns(catalog,product.id)) {
      let sku;
      do {
        if (++last>=1e12) throw Error('Limite de SKU atingido.');
        sku='PRD-'+String(last).padStart(6,'0');
      } while (used.has(sku));
      catalog[product.id]=sku;
      used.add(sku);
    }
    product.sku=catalog[product.id];
  }
  const productUnits=new Map(products.map(p=>[p.id,p.unit]));
  const moves=input.moves.map(m=>{
    if (!m || !validId(m.id) || !types.has(m.type) || !/^\d{4}-\d\d-\d\d$/.test(m.date)
      || (m.invoiceKey!=null && !/^\d{44}$/.test(m.invoiceKey)) || !bounded(m.name,180) || !bounded(m.supplier ?? '',180) || ![m.qty,m.price,m.fee,m.cost].every(decimal) || !m.qty
      || (m.lineTotal!=null && !decimal(m.lineTotal))
      || (m.unit!=null && !availableUnits.has(m.unit))) throw Error('Movimentação inválida.');
    validateMovementLots(m);
    return {...m, sku:catalog[m.id] || (bounded(m.sku,96) ? m.sku : ''), unit:m.unit || productUnits.get(m.id) || 'UN'};
  });
  const invoices=validateInvoices(input.invoices ?? []);
  const keys=new Set(invoices.map(note=>note.key));
  if (moves.some(move=>move.invoiceKey && (move.type!=='purchase' || !keys.has(move.invoiceKey)))) throw Error('Movimentação sem nota vinculada.');
  return {state:{products,moves,invoices,brand:input.brand,commerce:validateCommerce(input.commerce),fiscal:fiscalProfile(input.fiscal),tillSales:validateTillSales(input.tillSales,availableUnits),customUnits,lastSku:last},catalog,last};
}

export async function inventory(sql, req, res, user, session, body) {
  if (!user) return res.status(401).json({error:'Sessão encerrada. Entre novamente.'});
  const [row] = await sql`SELECT revision, data, catalog, last_sku FROM estoque_inventory WHERE user_id=${user.id}`;
  const revision=row?.revision ?? 0;
  if (req.method==='GET') return res.json({revision,state:row?.data ?? null});
  if (req.method!=='POST') return res.status(405).end();
  if (body.revision!==revision) return res.status(409).json({error:'O estoque foi alterado em outra sessão. Recarregue e tente novamente.'});
  let next;
  try {
    next=prepareStock(body.state,{catalog:row?.catalog ?? {},last:Number(row?.last_sku ?? 0)},!row || body.restore===true);
  } catch (error) {
    return res.status(400).json({error:error.message});
  }
  const asset=body.asset;
  if (asset!=null && !validInvoiceAsset(asset,next.state.invoices)) return res.status(400).json({error:'Arquivo de nota inválido ou acima de 2 MB.'});
  try {
    const written=await sql`
    WITH saved AS (
    INSERT INTO estoque_inventory(user_id,revision,data,catalog,last_sku)
    SELECT u.id, ${revision+1}, ${JSON.stringify(next.state)}::jsonb,
      ${JSON.stringify(next.catalog)}::jsonb, ${next.last}
    FROM estoque_users u JOIN estoque_sessions s ON s.user_id=u.id
    WHERE u.id=${user.id} AND u.active AND s.token=${session} AND s.expires_at>now()
    ON CONFLICT(user_id) DO UPDATE
    SET revision=excluded.revision,data=excluded.data,catalog=excluded.catalog,last_sku=excluded.last_sku
    WHERE estoque_inventory.revision=${revision}
    RETURNING revision
    ), archived AS (
      INSERT INTO estoque_invoice_files(user_id,invoice_key,file_type,content)
      SELECT ${user.id}, ${asset?.key ?? null}, ${asset?.type ?? null}, decode(${asset?.base64 ?? null},'base64')
      FROM saved WHERE ${Boolean(asset)}
    ) SELECT revision FROM saved`;
  if (!written.length) return res.status(409).json({error:'A sessão ou o estoque mudou. Recarregue e tente novamente.'});
    return res.json({revision:written[0].revision,state:next.state});
  } catch (error) {
    if (error.code==='23505' && asset) return res.status(409).json({error:'Esta nota já foi arquivada.'});
    throw error;
  }
}
