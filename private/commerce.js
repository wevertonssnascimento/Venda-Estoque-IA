const validProfiles=new Set(['geral','supermercado','mercearia','acougue','materiais','deposito']);
const digits=value=>typeof value==='string' && /^[0-9]{4,32}$/.test(value);
const qty=value=>Number.isFinite(value)&&value>0&&value<=1e12&&round(value)===value;
const round=value=>Math.round(value*1e6)/1e6;
const clean=(value,max)=>typeof value==='string'&&value.length<=max;
function dateOk(value) {
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d$/.test(value))return false;
  const time=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value;
}
function validateLot(lot) {
  if (!lot || !clean(lot.code,64) || !lot.code.trim() ||
      (lot.expiry!=='' && !dateOk(lot.expiry)) || !qty(lot.qty)) throw Error('Lote inválido.');
  return {code:lot.code.trim(),expiry:lot.expiry,qty:lot.qty};
}
export function validateCommerce(commerce) {
  if(commerce==null)return undefined;
  if(!validProfiles.has(commerce.profile)||!Number.isInteger(commerce.alertDays)||commerce.alertDays<0||commerce.alertDays>365) {
    throw Error('Confira o perfil da loja e o prazo de alerta.');
  }
  return {profile:commerce.profile,alertDays:commerce.alertDays};
}
export function normalizeCommerceProduct(product,barcodes) {
  const barcode=product.barcode??'';
  const location=product.location??'';
  const internalBarcode=product.internalBarcode??'';
  if (!clean(location,100) || (barcode!==''&&!digits(barcode)) ||
      (internalBarcode!==''&&(typeof internalBarcode!=='string'||!/^29[0-9]{14}$/.test(internalBarcode))) ||
      (product.trackLots!=null&&typeof product.trackLots!=='boolean')) throw Error('Código de barras ou local inválido.');
  for(const code of new Set([barcode,internalBarcode].filter(Boolean))){
    if(barcodes.has(code))throw Error('Este código de barras já pertence a outro produto.');
    barcodes.add(code);
  }
  if (product.lots!=null && (!Array.isArray(product.lots)||product.lots.length>2000)) throw Error('Lotes inválidos.');
  const lots=(product.lots??[]).map(validateLot);
  const keys=new Set(lots.map(lot=>lot.code.toLowerCase()+'\u0000'+lot.expiry));
  if (keys.size!==lots.length) throw Error('Há lotes repetidos para este produto.');
  if (product.trackLots ? round(lots.reduce((total,lot)=>total+lot.qty,0))!==product.qty : lots.length>0) {
    throw Error('O saldo e a soma dos lotes precisam coincidir.');
  }
  return {...product,barcode,internalBarcode,location:location.trim(),trackLots:product.trackLots===true,lots};
}
export function validateMovementLots(movement) {
  if (movement.lotAllocations==null) return;
  if (!Array.isArray(movement.lotAllocations)||movement.lotAllocations.length>2000) throw Error('Lotes da movimentação inválidos.');
  const parts=movement.lotAllocations.map(validateLot);
  if (parts.length && round(parts.reduce((sum,lot)=>sum+lot.qty,0))!==movement.qty) throw Error('As quantidades dos lotes divergem da movimentação.');
}
