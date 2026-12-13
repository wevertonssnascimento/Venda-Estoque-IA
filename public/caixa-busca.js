const cashierSearchIndexes=new WeakMap();
function findCashierProducts(products,query) {
  const norm=text=>String(text??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const search=norm(query);
  if(!search)return [];
  let index=cashierSearchIndexes.get(products);
  if(!index){
    index=products.filter(product=>product.qty>0).map(product=>{
      const name=norm(product.name);
      return {product,name,words:name.split(/[^a-z0-9]+/),sku:norm(product.sku),barcode:product.barcode||'',internalBarcode:product.internalBarcode||''};
    });
    cashierSearchIndexes.set(products,index);
  }
  const terms=search.split(/\s+/);
  const priority=[[],[],[]];
  for(const item of index){
    const code=item.sku.startsWith(search)||item.barcode.startsWith(search)||item.internalBarcode.startsWith(search);
    if(code||item.name.startsWith(search))priority[0].push(item.product);
    else if(terms.every(word=>item.words.some(name=>name.startsWith(word))))priority[1].push(item.product);
    else if(item.name.includes(search))priority[2].push(item.product);
  }
  return priority.flat().slice(0,12);
}
