function matchInvoiceProduct(item,products) {
  const barcode=barcodeProduct(products,item.barcode);
  if(barcode)return barcode;
  const name=norm(item.name||'').trim();
  if(!name)return null;
  const exact=products.filter(product=>norm(product.name).trim()===name &&
    (!item.unit||convertQuantity(1,item.unit,product.unit)!==null));
  return exact.length===1?exact[0]:null;
}
function applySupplierBarcode(products,product,value) {
  const code=String(value??'').trim();
  if(!code)return;
  if(!/^[0-9]{4,32}$/.test(code))throw Error('Confira o código de barras de '+product.name+'.');
  if(barcodeProduct(products.filter(item=>item.id!==product.id),code)){
    throw Error('O código de barras '+code+' já pertence a outro produto. Confira o vínculo da nota.');
  }
  if(!product.barcode||product.barcode===product.internalBarcode){
    product.barcode=code;
    return;
  }
  if(!barcodeProduct([{barcode:product.barcode}],code)){
    throw Error('O código na nota difere do código cadastrado para '+product.name+'. Confira o vínculo ou edite o cadastro.');
  }
}
function encodeInvoiceFile(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=()=>reject(Error('Não foi possível ler o arquivo.'));
    reader.readAsDataURL(file);
  });
}
async function invoicePhotoArchive(file) {
  const photo=await createImageBitmap(file);
  const scale=Math.min(1,1600/Math.max(photo.width,photo.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(photo.width*scale));
  canvas.height=Math.max(1,Math.round(photo.height*scale));
  const context=canvas.getContext('2d');
  context.fillStyle='#fff';
  context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(photo,0,0,canvas.width,canvas.height);
  photo.close();
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
    if (blob && blob.size<=2_000_000) resolve(blob);
    else reject(Error('Não foi possível reduzir a foto.'));
  },'image/jpeg',.75));
}
function parseInvoiceXml(text) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('XML com declaração não suportada.');
  const document=new DOMParser().parseFromString(text,'application/xml');
  const all=(node,name)=>[...node.getElementsByTagNameNS('*',name)];
  const value=(node,name)=>node && all(node,name)[0]?.textContent.trim() || '';
  const info=all(document,'infNFe')[0];
  if (!info || all(document,'parsererror').length) throw Error('Selecione um XML de NF-e ou NFC-e válido.');
  const issue=all(info,'ide')[0];
  const model=value(issue,'mod');
  if (!['55','65'].includes(model)) throw Error('Modelo de nota fiscal incompatível.');
  const key=info.getAttribute('Id')?.replace(/^NFe/,'') || value(document,'chNFe');
  if (!/^\d{44}$/.test(key)) throw Error('A chave de acesso da nota está ausente.');
  const items=all(info,'det').map(line=>{
    const product=all(line,'prod')[0];
    const unit=value(product,'uCom');
    const barcode=value(product,'cEAN');
    const traces=all(product,'rastro');
    const lot=traces.length===1?traces[0]:null;
    return {name:value(product,'xProd'),code:value(product,'cProd'),unit:invoiceUnit(unit),originalUnit:unit,
      qty:value(product,'qCom'),price:value(product,'vUnCom'),barcode:/^[0-9]{4,32}$/.test(barcode)?barcode:'',
      lotCode:value(lot,'nLote'),lotExpiry:value(lot,'dVal')};
  });
  if (items.length===0 || items.length>500) throw Error('A nota precisa conter de 1 a 500 itens.');
  return {key,supplier:value(all(info,'emit')[0],'xNome'),date:(value(issue,'dhEmi')||value(issue,'dEmi')).slice(0,10),items};
}
function invoiceUnit(unit) {
  return Object.hasOwn(units,unit.toUpperCase()) ? unit.toUpperCase() : spokenUnits[norm(unit)] || '';
}
function parseInvoicePhoto(text) {
  const lines=text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const key=lines.map(line=>line.replace(/[\s.\-]/g,'')).find(line=>/^\d{44}$/.test(line))
    || text.match(/\b(?:\d{4}[ .-]+){10}\d{4}\b/)?.[0].replace(/\D/g,'') || '';
  const items=[];
  for (const line of lines) {
    const row=line.match(/^(?:(\d{1,14})\s+)?(.+?\p{L}.*?)\s+(UN|UND|KG|G|L|ML|M2|M²|M|CX|PCT|DZ|PAR|KIT)\s+(\d+(?:[,.]\d+)?)\s+(\d+[,.]\d{2,10})(?:\s+[\d.,]+)?$/iu)
      || line.match(/^(?:(\d{1,14})\s+)?(.+?\p{L}.*?)\s+(\d+(?:[,.]\d+)?)\s+(UN|UND|KG|G|L|ML|M2|M²|M|CX|PCT|DZ|PAR|KIT)\s+(\d+[,.]\d{2,10})(?:\s+[\d.,]+)?$/iu);
    if (!row) continue;
    const [,code,name,first,second,price]=row;
    const unitText=/^\d/.test(first)?second:first;
    items.push({code:code||'',name,unit:invoiceUnit(unitText.replace(/^UND$/i,'UN').replace(/^M2$/i,'M²')),qty:(unitText===first?second:first).replace(',','.'),price:price.replace(',','.')});
  }
  const date=text.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
  const supplierLine=lines.findIndex(line=>/cnpj/i.test(line));
  const supplier=lines.map(line=>line.match(/^(?:emitente|fornecedor|raz[aã]o social)\s*:\s*(.+)$/i)?.[1]).find(Boolean)
    || (supplierLine>0 && /\p{L}/u.test(lines[supplierLine-1]) ? lines[supplierLine-1] : '');
  return {key,supplier,date:date?[date[3],date[2],date[1]].join('-'):'',items:items.slice(0,500)};
}
function showInvoiceHistory(invoices) {
  const container=document.getElementById('invoiceHistory');
  container.replaceChildren();
  for (const invoice of invoices.slice().reverse()) {
    const details=document.createElement('details');
    const title=document.createElement('summary');
    title.textContent=invoice.date+' · '+invoice.supplier+' · '+invoice.items+' itens';
    const key=document.createElement('p');
    key.textContent='Chave: '+invoice.key;
    details.append(title,key);
    if (invoice.archived) {
      const download=document.createElement('a');
      download.href='/api/auth?action=invoice-file&key='+encodeURIComponent(invoice.key);
      download.textContent='Baixar arquivo da nota';
      details.append(download);
    }
    container.append(details);
  }
}
function bindInvoices({getState,save}) {
  const byId=id=>document.getElementById(id);
  const status=byId('invoiceStatus');
  const review=byId('invoiceReview');
  function field(label,name,value,{type='text',max,required=true}={}) {
    const wrapper=document.createElement('label');
    wrapper.textContent=label;
    const input=document.createElement('input');
    Object.assign(input,{name,type,value:value??'',required});
    if (max) input.maxLength=max;
    if (type==='number') {input.step='any';input.min='0';}
    wrapper.append(input);
    return wrapper;
  }
  const setStatus=message=>{status.textContent=message};
  let loading=false;
  function display(draft,source,archive,recognized='') {
    const form=document.createElement('form');
    const header=document.createElement('div');
    header.className='fields';
    header.append(field('Chave de acesso (44 dígitos)','key',draft.key,{max:44}),field('Fornecedor','supplier',draft.supplier,{max:180}),field('Data da nota','date',draft.date,{type:'date'}));
    const rows=document.createElement('div');
    function addItem(item={}) {
      const row=document.createElement('fieldset');
      row.className='fields';
      const legend=document.createElement('legend');
      legend.textContent='Item'+(item.code?' · '+item.code:'')+(item.originalUnit?' · unidade na nota: '+item.originalUnit:'');
      const products=getState().products;
      const match=document.createElement('label');
      match.textContent='Vincular a estoque';
      const select=document.createElement('select');
      select.name='product';
      select.required=true;
      select.add(new Option('Selecione um produto ou crie um novo',''));
      select.add(new Option('Criar produto','new'));
      const barcodeMatch=matchInvoiceProduct(item,products);
      const suggested=barcodeMatch?[barcodeMatch,...findSimilar(item.name||'',products).filter(product=>product.id!==barcodeMatch.id)]:findSimilar(item.name||'',products);
      const order=[...suggested,...products.filter(p=>!suggested.includes(p))];
      for (const p of order) select.add(new Option((suggested.includes(p)?'Sugestão · ':'')+p.name+' · '+p.sku+' · '+p.unit,p.id));
      if(barcodeMatch)select.value=barcodeMatch.id;
      match.append(select);
      const unit=document.createElement('label');
      unit.textContent='Unidade da entrada';
      const unitSelect=document.createElement('select');
      unitSelect.name='unit';
      unitSelect.required=true;
      unitSelect.add(new Option('Selecione',''));
      for (const [code,description] of Object.entries(units)) unitSelect.add(new Option(code+' · '+description,code));
      unitSelect.value=item.unit||'';
      unit.append(unitSelect);
      const remove=document.createElement('button');
      remove.type='button';
      remove.textContent='Remover item';
      remove.onclick=()=>row.remove();
      row.append(legend,field('Descrição','name',item.name,{max:180}),match,unit,
        field('Quantidade','qty',item.qty,{type:'number'}),field('Custo unitário','price',item.price,{type:'number'}),
        field('Lote','lotCode',item.lotCode,{max:64,required:false}),
        field('Validade','lotExpiry',item.lotExpiry,{type:'date',required:false}),
        field('Código de barras','barcode',item.barcode,{max:32,required:false}),remove);
      rows.append(row);
    }
    for (const item of draft.items) addItem(item);
    if (!draft.items.length) addItem();
    const add=document.createElement('button');
    add.type='button';
    add.textContent='Adicionar item';
    add.onclick=()=>{if (rows.children.length<500) addItem()};
    const confirm=document.createElement('button');
    confirm.textContent='Confirmar entrada no estoque';
    const cancel=document.createElement('button');
    cancel.type='button';
    cancel.textContent='Descartar rascunho';
    cancel.onclick=()=>{review.replaceChildren();setStatus('')};
    form.append(header,rows,add,' ',confirm,' ',cancel);
    form.onsubmit=async event=>{
      event.preventDefault();
      const data=new FormData(form);
      const key=String(data.get('key')).trim(),supplier=String(data.get('supplier')).trim(),date=String(data.get('date'));
      try {
        if (!/^\d{44}$/.test(key) || !supplier || !/^\d{4}-\d\d-\d\d$/.test(date)) throw Error('Confira a chave, o fornecedor e a data.');
        const next=structuredClone(getState());
        next.invoices??=[];
        if (next.invoices.some(invoice=>invoice.key===key)) throw Error('Esta nota já foi lançada.');
        if (!rows.children.length) throw Error('Inclua pelo menos um item.');
        for (const row of rows.children) {
          const value=name=>row.querySelector('[name="'+name+'"]').value;
          const name=value('name').trim(),unit=value('unit'),price=Number(value('price')),quantity=Number(value('qty'));
          if (!name || !quantity || quantity<0 || !Number.isFinite(price) || price<0) throw Error('Confira nome, quantidade e custo dos itens.');
          let product=next.products.find(p=>p.id===value('product'));
          if (!product && value('product')==='new') {
            product={id:crypto.randomUUID(),name,unit,qty:0,min:0,cost:price,price,category:'',aliases:'',
              barcode:'',trackLots:Boolean(value('lotCode').trim()),lots:[]};
            next.products.push(product);
          }
          if (!product) throw Error('Selecione o produto para '+name+'.');
          const converted=convertQuantity(quantity,unit,product.unit);
          const qty=roundedQty(converted);
          if (converted===null || qty<=0) throw Error('Confira a unidade de '+name+'.');
          applySupplierBarcode(next.products,product,value('barcode'));
          applyMovement(next,product,{id:product.id,type:'purchase',qty,price:price*quantity/qty,fee:0,date,supplier,invoiceKey:key,lotCode:value('lotCode'),lotExpiry:value('lotExpiry')});
        }
        next.invoices.push({key,supplier,date,source,archived:true,items:rows.children.length});
        await save(next,false,{...archive,key});
        review.replaceChildren();
        setStatus('Nota confirmada. Entrada registrada no estoque.');
      } catch(error) {setStatus(error.message)}
    };
    review.replaceChildren(form);
    if (recognized) {
      const details=document.createElement('details');
      const summary=document.createElement('summary');
      summary.textContent='Ver texto reconhecido';
      const text=document.createElement('pre');
      text.style.whiteSpace='pre-wrap';
      text.textContent=recognized;
      details.append(summary,text);
      review.append(details);
    }
    setStatus(source==='xml'?'Confira os itens do XML e escolha os produtos antes de confirmar.':
      draft.items.length?'Confira os itens reconhecidos na foto antes de confirmar.':'Nenhum item reconhecido na foto. Tente outra imagem ou envie o XML. Você também pode preencher os itens manualmente.');
  }
  byId('invoiceXml').onchange=async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if (!file || loading) return;
    try {
      if (file.size>2_000_000) throw Error('Selecione um XML de até 2 MB.');
      setStatus('Lendo o XML da nota…');
      display(parseInvoiceXml(await file.text()),'xml',{type:'xml',base64:await encodeInvoiceFile(file)});
    } catch (error) {setStatus(error.message)}
  };
  byId('invoicePhoto').onchange=async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if (!file || loading) return;
    let worker;
    loading=true;
    try {
      if (!file.type.startsWith('image/') || file.size>15_000_000) throw Error('Selecione uma foto de até 15 MB.');
      setStatus('Preparando a leitura da nota…');
      if (!window.Tesseract) await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src='/ocr/tesseract.min.js';
        script.onload=resolve;
        script.onerror=()=>reject(Error('Leitor indisponível. Você pode importar o XML.'));
        document.head.append(script);
      });
      worker=await Tesseract.createWorker('por',1,{workerPath:new URL('/ocr/worker.min.js',location.origin).href,corePath:new URL('/ocr',location.origin).href,langPath:new URL('/ocr/lang',location.origin).href,errorHandler:()=>{},logger:event=>{
        if (event.status==='recognizing text') setStatus('Lendo a nota… '+Math.round(event.progress*100)+'%');
      }});
      const result=await worker.recognize(file);
      display(parseInvoicePhoto(result.data.text),'foto',{type:'jpg',base64:await encodeInvoiceFile(await invoicePhotoArchive(file))},result.data.text);
    } catch (error) {setStatus(error.message || String(error || 'Falha ao ler a foto. Tente o XML.'))}
    finally {loading=false;await worker?.terminate()}
  };
}
