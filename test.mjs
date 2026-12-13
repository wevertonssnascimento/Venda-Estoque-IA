import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {prepareStock} from './private/stock.js';
import {configuredFiscalIssuer,fiscalUfs,suggestedFiscalIssuer,fiscalIssuerOptions} from './public/fiscal-issuers.js';

const voice=readFileSync('public/inventory.js','utf8');
const invoice=readFileSync('public/invoice.js','utf8');
const browser=vm.createContext({norm:text=>String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()});
vm.runInContext(voice+'\n'+invoice,browser);
const run=expression=>JSON.parse(vm.runInContext('JSON.stringify('+expression+')',browser));
const empty={catalog:{},last:0};
const product=(id,fields={})=>({id,name:'Queijo',qty:1.25,min:.5,cost:20,price:30,...fields});
const snapshot=(products,moves=[],invoices=[])=>({products,moves,invoices});
const movement={id:'a',type:'purchase',qty:.75,price:14,fee:0,cost:15,date:'2026-12-12',name:'Queijo',supplier:'Serra Azul'};
const key='3'.repeat(44);
test('SKU sequences are tenant scoped and retain removed codes across restore',()=>{
  const first=prepareStock(snapshot([product('a')]),empty,false);
  const removal=prepareStock(snapshot([]),first,true);
  const second=prepareStock(snapshot([product('b',{sku:'PRD-000001'})]),removal,true);
  assert.equal(first.state.products[0].sku,'PRD-000001');
  assert.equal(second.state.products[0].sku,'PRD-000002');
  assert.equal(prepareStock(snapshot([product('c')]),empty,false).state.products[0].sku,'PRD-000001');
  const restored=prepareStock(snapshot([product('a'),product('b')]),second,true);
  assert.deepEqual(restored.state.products.map(p=>p.sku),['PRD-000001','PRD-000002']);
});
test('legacy units and high SKUs survive while fractional purchases retain supplier',()=>{
  const first=prepareStock(snapshot([product('a',{sku:'PRD-000030'})],[movement]),empty,true);
  assert.equal(first.state.products[0].unit,'UN');
  assert.equal(first.state.moves[0].qty,.75);
  assert.equal(first.state.moves[0].supplier,'Serra Azul');
  assert.equal(prepareStock(snapshot([product('b')]),first,false).state.products[0].sku,'PRD-000031');
});
test('registers spoken and typed products including fractional starting quantity',()=>{
  const draft=run('parseRegistration("Cadastrar Queijo minas, quilo, preço 30, custo 20, estoque inicial 1,5")');
  assert.deepEqual(draft,{name:'Queijo minas',qty:1.5,unit:'KG',price:30,cost:20});
  assert.equal(run('findSimilar("camizetas",[{name:"Camiseta branca",sku:"PRD-000001"}])')[0].sku,'PRD-000001');
});
test('understands fractional incoming stock with supplier and weighted cost',()=>{
  assert.deepEqual(run('parseMovement("recebi 1,5 quilo de queijo do fornecedor serra azul por 20 reais cada")'),
    {query:'queijo',supplier:'serra azul',unit:'KG',qty:1.5,price:20,type:'purchase'});
  assert.equal(run('parseMovement("vendi meio quilo de queijo").qty'),.5);
  assert.equal(run('convertQuantity(500,"G","KG")'),.5);
  assert.equal(run('convertQuantity(2,"CX","UN")'),null);
});
test('recognizes photo rows with original size and unit cost',()=>{
  const text='FORNECEDOR: Serra Azul\n12/12/2026\n'+key+'\n123 QUEIJO MINAS KG 1,500 20,00 30,00';
  const result=run('parseInvoicePhoto('+JSON.stringify(text)+')');
  assert.equal(result.supplier,'Serra Azul');
  assert.equal(result.key,key);
  assert.equal(result.items[0].qty,'1.500');
  assert.equal(result.items[0].price,'20.00');
  assert.equal(result.items[0].unit,'KG');
});
test('rejects duplicate notes and retains confirmed invoice metadata',()=>{
  const invoiceRecord={key,supplier:'Serra Azul',date:'2026-12-12',source:'foto',items:1};
  const entry={...movement,invoiceKey:key};
  const first=prepareStock(snapshot([product('a')],[entry],[invoiceRecord]),empty,false);
  assert.equal(first.state.invoices[0].key,key);
  assert.equal(first.state.moves[0].invoiceKey,key);
  assert.throws(()=>prepareStock(snapshot([],[],[invoiceRecord,invoiceRecord]),empty,false),/duplicada/);
});
test('compiles browser inline scripts and checks PWA icon files',()=>{
  for (const path of ['private/app.html','public/index.html','public/admin.html','public/senha.html']) {
    for (const [,script] of readFileSync(path,'utf8').matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) new vm.Script(script);
  }
  const manifest=JSON.parse(readFileSync('public/manifest.webmanifest','utf8'));
  assert.equal(manifest.name,'Venda Estoque IA');
  for (const icon of manifest.icons) {
    const png=readFileSync('public'+icon.src);
    assert.equal(png.readUInt32BE(16),Number(icon.sizes.split('x')[0]));
  }
});

test('QR etiqueta a stable product ID and can be read back',async()=>{
  const {default:generate}=await import('qrcode-generator');
  const {default:decode}=await import('jsqr');
  vm.runInContext(readFileSync('public/qr.js','utf8'),browser);
  const payload=run('qrPayload("item-1")');
  const qr=generate(0,'M');
  qr.addData(payload);
  qr.make();
  const scale=5,margin=4;
  const size=(qr.getModuleCount()+margin*2)*scale;
  const pixels=new Uint8ClampedArray(size*size*4).fill(255);
  for(let row=0;row<qr.getModuleCount();row++){
    for(let col=0;col<qr.getModuleCount();col++){
      if(qr.isDark(row,col)){
        for(let y=0;y<scale;y++)for(let x=0;x<scale;x++){
          const at=(((row+margin)*scale+y)*size+(col+margin)*scale+x)*4;
          pixels.fill(0,at,at+3);
        }
      }
    }
  }
  const scanned=decode(pixels,size,size);
  assert.equal(scanned.data,payload);
  assert.equal(run('qrProduct('+JSON.stringify(scanned.data)+')'),'item-1');
  assert.equal(run('qrProduct("https://example.invalid")'),null);
});

test('dashboard reflects month, category and catalog funnel',()=>{
  vm.runInContext(readFileSync('public/dashboard.js','utf8'),browser);
  const sample={products:[product('a',{category:'Frios'}),product('b',{category:'Frios'}),product('c',{category:'Outros'})],
    moves:[{...movement,id:'a',type:'sale',qty:.5,price:20,date:'2026-12-01'},{...movement,id:'a',type:'purchase',date:'2026-12-05'},
    {...movement,id:'b',type:'loss',date:'2026-12-08'},{...movement,id:'c',type:'sale',date:'2026-11-01'}]};
  const report=run('dashboardData('+JSON.stringify(sample)+', {month:"2026-12",category:"Frios",product:""})');
  assert.equal(report.gross,10);
  assert.equal(report.products.length,2);
  assert.equal(report.moved,2);
  assert.equal(report.sold,1);
  assert.equal(report.daily.length,31);
  assert.equal(report.daily[0].gross,10);
  const empty=run('dashboardData({products:[],moves:[]},{month:"2028-02",category:"",product:""})');
  assert.equal(empty.daily.length,29);
  assert.equal(empty.gross,0);
});

test('commerce validates unique barcodes and lots for each company',()=>{
  const first=product('a',{barcode:'0123456789012',unit:'M³',location:'Corredor A',qty:1.25,trackLots:true,lots:[{code:'L1',expiry:'2026-12-22',qty:1.25}]});
  const prepared=prepareStock({...snapshot([first]),commerce:{profile:'deposito',alertDays:14}},empty,false);
  assert.equal(prepared.state.products[0].barcode,'0123456789012');
  assert.equal(prepared.state.commerce.profile,'deposito');
  assert.throws(()=>prepareStock(snapshot([first,product('b',{barcode:first.barcode})]),empty,false),/código de barras/);
  assert.throws(()=>prepareStock(snapshot([{...first,qty:2}]),empty,false),/soma dos lotes/);
});
test('checkout uses available lots by expiration and records change',async()=>{
  const {buildCheckout}=await import('./private/checkout.js');
  const stock={products:[product('a',{sku:'PRD-000001',qty:3,unit:'KG',price:20,trackLots:true,lots:[
    {code:'expired',expiry:'2026-12-01',qty:1},{code:'later',expiry:'2026-12-24',qty:1},{code:'earlier',expiry:'2026-12-16',qty:1}
  ]})],moves:[],invoices:[]};
  const who={saleId:'sale-1',id:'login-1',operator:'Teste'};
  const sale=buildCheckout(stock,[{id:'a',qty:1.5}],{method:'dinheiro',received:3500},who,'2026-12-12');
  assert.equal(sale.total,3000);
  assert.equal(sale.change,500);
  assert.deepEqual(stock.moves[0].lotAllocations.map(x=>[x.code,x.qty]),[['earlier',1],['later',.5]]);
  assert.deepEqual(stock.products[0].lots.map(x=>[x.code,x.qty]),[['expired',1],['later',.5]]);
  assert.throws(()=>buildCheckout(stock,[{id:'a',qty:1}],{method:'pix'},who,'2026-12-12'),/Saldo disponível/);
  assert.equal(prepareStock(stock,empty,false).state.tillSales[0].operator,'Teste');
});

test('custom measurement units are tenant-scoped and persist on products and movements',()=>{
  const item=product('a',{unit:'BJA'});
  const state={...snapshot([item],[{...movement,unit:'BJA'}]),customUnits:[{code:'BJA',name:'Bandeja'}]};
  const saved=prepareStock(state,empty,false);
  assert.equal(saved.state.products[0].unit,'BJA');
  assert.equal(saved.state.moves[0].unit,'BJA');
  assert.deepEqual(saved.state.customUnits,[{code:'BJA',name:'Bandeja'}]);
  assert.throws(()=>prepareStock({...state,customUnits:[]},empty,false),/Produto inválido/);
  assert.throws(()=>prepareStock({...state,customUnits:[{code:'UN',name:'Outra unidade'}]},empty,false),/Unidade de medida/);
  assert.throws(()=>prepareStock({...state,customUnits:[{code:'BJA',name:'Bandeja'},{code:'BJA',name:'Outra'}]},empty,false),/Unidade de medida/);
});
test('registered unit is available to typed and spoken product and movement commands',()=>{
  vm.runInContext(readFileSync('public/commerce.js','utf8'),browser);
  run('syncUnits([{code:"BJA",name:"Bandeja"}]) || null');
  assert.equal(run('parseRegistration("Cadastre Morango, bandeja, preço 8").unit'),'BJA');
  assert.equal(run('parseMovement("vendi duas bandeja de morango").unit'),'BJA');
  run('syncUnits([]) || null');
  assert.equal(run('parseRegistration("Cadastre Morango, bandeja, preço 8").unit ?? null'),null);
});

test('checkout applies percentage discounts and splits payments with correct cash change',async()=>{
  const {buildCheckout}=await import('./private/checkout.js');
  const make=()=>({products:[product('a',{sku:'PRD-000001',price:10,unit:'UN'}),product('b',{sku:'PRD-000002',price:20,unit:'UN'})],moves:[]});
  const stock=make(), who={saleId:'pdv-1',id:'operator-1',operator:'Teste'};
  const cart=[{id:'a',qty:1},{id:'b',qty:1}];
  const sale=buildCheckout(stock,cart,{method:'misto',parts:[{method:'pix',amount:1500},{method:'dinheiro',amount:1200}],
    received:1500,discount:{type:'percent',value:1000}},who,'2026-12-12');
  assert.equal(sale.gross,3000);
  assert.equal(sale.total,2700);
  assert.equal(sale.discount,300);
  assert.equal(sale.change,300);
  assert.deepEqual(stock.moves.map(move=>move.lineTotal),[9,18]);
  assert.equal(prepareStock(stock,empty,false).state.tillSales[0].payments[0].amount,1500);
  assert.throws(()=>buildCheckout(make(),cart,{method:'misto',parts:[{method:'pix',amount:3000},{method:'debito',amount:100}],
    discount:{type:'none',value:0}},who,'2026-12-12'),/divisão/);
  assert.equal(buildCheckout(make(),cart,{method:'credito',discount:{type:'amount',value:500}},who,'2026-12-12').total,2500);
});

test('browser scanner keeps scanning empty frames and decodes EAN-13',()=>{
  const zxingBrowser=vm.createContext({});
  zxingBrowser.window=zxingBrowser;
  vm.runInContext(readFileSync('node_modules/@zxing/library/umd/index.min.js','utf8'),zxingBrowser);
  const zxing=zxingBrowser.ZXing;
  const left=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  const parity=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
  const pack='789123456789';
  const checksum=(10-[...pack].reduce((total,c,i)=>total+Number(c)*(i%2?3:1),0)%10)%10;
  const code=pack+checksum;
  const flip=x=>[...x].map(v=>v==='1'?'0':'1').join('');
  const dataLeft=[...code.slice(1,7)].map((value,i)=>parity[Number(code[0])][i]==='L'?left[value]:[...flip(left[value])].reverse().join('')).join('');
  const right=[...code.slice(7)].map(value=>flip(left[value])).join('');
  const bits='000000000000101'+dataLeft+'01010'+right+'101000000000000';
  const scale=4,height=140,width=bits.length*scale;
  const frame={width,height,data:new Uint8ClampedArray(width*height*4).fill(255)};
  for(let x=0;x<width;x++){
    if(bits[Math.floor(x/scale)]!=='1')continue;
    for(let y=10;y<height-10;y++)frame.data.fill(0,(y*width+x)*4,(y*width+x)*4+3);
  }
  const reader=new zxing.MultiFormatReader();
  const formats=['EAN_13','EAN_8','UPC_A','UPC_E','ITF','CODE_128'].map(name=>zxing.BarcodeFormat[name]);
  reader.setHints(new Map([[zxing.DecodeHintType.POSSIBLE_FORMATS,formats]]));
  const blank={width,height,data:new Uint8ClampedArray(width*height*4).fill(255)};
  Object.assign(browser,{barcodeFrame:frame,blankBarcodeFrame:blank,barcodeApi:zxing,barcodeReader:reader,Uint8ClampedArray});
  assert.equal(run('readRetailBarcode(blankBarcodeFrame,barcodeApi,barcodeReader)'),null);
  assert.equal(run('readRetailBarcode(barcodeFrame,barcodeApi,barcodeReader)'),code);
  frame.data.fill(255);
  assert.equal(run('readRetailBarcode(barcodeFrame,barcodeApi,barcodeReader)'),null);
  assert.equal(run('barcodeProduct([{id:"a",barcode:"123456789012"}],"0123456789012").id'),'a');
  assert.equal(run('barcodeProduct([{id:"a",barcode:"0123456789012"},{id:"b",barcode:"123456789012"}],"00123456789012")'),null);
});

test('cashier suggestions match name prefixes, accents and code while excluding unavailable products',()=>{
  vm.runInContext(readFileSync('public/caixa-busca.js','utf8'),browser);
  const products=[{id:'a',name:'Pão integral',qty:0,sku:'PRD-1',barcode:''},
    {id:'b',name:'Fita Crepe 15 MM',qty:45,sku:'PRD-2',barcode:'78901'},
    {id:'c',name:'Carne Contra Filé',qty:150,sku:'PRD-3',barcode:'',internalBarcode:'2900000000000001'}];
  const search=query=>run('findCashierProducts('+JSON.stringify(products)+','+JSON.stringify(query)+').map(p=>p.id)');
  assert.deepEqual(search('fi'),['b','c']);
  assert.deepEqual(search('contra fi'),['c']);
  assert.deepEqual(search('FILE'),['c']);
  assert.deepEqual(search('789'),['b']);
  assert.deepEqual(search('2900'),['c']);
  assert.deepEqual(search('pao'),[]);
  assert.deepEqual(search(''),[]);
});
test('supplier barcode takes precedence while a printed internal label remains readable',()=>{
  const old='2900000000000001',original='7891234567895';
  browser.barcodeTestProduct={id:'a',name:'Fita',barcode:old,internalBarcode:old};
  run('applySupplierBarcode([barcodeTestProduct],barcodeTestProduct,"'+original+'") || null');
  assert.equal(browser.barcodeTestProduct.barcode,original);
  assert.equal(run('barcodeProduct([barcodeTestProduct],"'+old+'").id'),'a');
  assert.throws(()=>run('applySupplierBarcode([barcodeTestProduct],barcodeTestProduct,"123456") || null'),/difere/);
  const a=product('a',browser.barcodeTestProduct);
  assert.throws(()=>prepareStock(snapshot([a,product('b',{barcode:old})]),empty,false),/já pertence/);
});
test('internal labels use scannable Code 128',async()=>{
  browser.crypto=globalThis.crypto;
  const code=run('newInternalBarcode([])');
  assert.match(code,/^29[0-9]{14}$/);
  const JsBarcode=(await import('jsbarcode')).default;
  const target={};
  JsBarcode(target,code,{format:'CODE128',displayValue:false});
  const bits='000000000000'+target.encodings.map(x=>x.data).join('')+'000000000000';
  const scale=3,width=bits.length*scale,height=80;
  const frame={width,height,data:new Uint8ClampedArray(width*height*4).fill(255)};
  for(let x=0;x<width;x++)if(bits[Math.floor(x/scale)]==='1')for(let y=10;y<height-10;y++){
    const pixel=(y*width+x)*4;frame.data.fill(0,pixel,pixel+3);
  }
  const api=await import('@zxing/library');
  const reader=new api.MultiFormatReader();
  reader.setHints(new Map([[api.DecodeHintType.POSSIBLE_FORMATS,[api.BarcodeFormat.CODE_128]]]));
  Object.assign(browser,{barcodeFrame:frame,barcodeApi:api,barcodeReader:reader,Uint8ClampedArray});
  assert.equal(run('readRetailBarcode(barcodeFrame,barcodeApi,barcodeReader)'),code);
});

test('removing a product preserves historical movements and reserves its SKU',()=>{
  const first=prepareStock(snapshot([product('a')],[movement]),empty,false);
  const removed=prepareStock(snapshot([],first.state.moves),first,false);
  assert.equal(removed.state.products.length,0);
  assert.deepEqual(removed.state.moves,first.state.moves);
  assert.equal(removed.catalog.a,first.catalog.a);
});

test('fiscal setup retains the establishment and issuer without storing credentials',()=>{
  const prepared=prepareStock({...snapshot([]),fiscal:{uf:'MG',environment:'homologacao',issuer:' Emissor atual ',secret:'not stored'}},empty,false);
  assert.deepEqual(prepared.state.fiscal,{uf:'MG',environment:'homologacao',issuer:'Emissor atual'});
  assert.throws(()=>prepareStock({...snapshot([]),fiscal:{uf:'XX',environment:'producao',issuer:''}},empty,false),/Confira a UF/);
});

test('movement filters distinguish the recorded operator from entries outside checkout',()=>{
  vm.runInContext(readFileSync('public/movement-history.js','utf8'),browser);
  assert.equal(run('movementValueInCents({qty: 0.375, price: 26.99})'),1012);
  assert.equal(run('movementValueInCents({qty: 3, price: 10, lineTotal: 27})'),2700);
  assert.equal(run('movementValueInCents({qty: 3, price: 10, lineTotal: 0})'),0);
  const state={moves:[{id:'a',tillSaleId:'v1'},{id:'b'},{id:'c',tillSaleId:'legacy'}],tillSales:[{id:'v1',actorId:'user-1',operator:'Operadora Ana'}]};
  assert.deepEqual(run('movementOrigins('+JSON.stringify(state)+').map(row=>[row.key,row.label])'),[
    ['operator:user-1','Operadora Ana'],['outside','Fora do Caixa'],['unknown','Caixa não identificado']
  ]);
});

test('invoice automatically selects a unique barcode or compatible exact name',()=>{
  const catalog=[{id:'fruit',name:'Maçã Gala',unit:'KG',barcode:'7891234567895'},
    {id:'rice',name:'Arroz',unit:'SC',barcode:''}];
  const match=(item,products=catalog)=>run('matchInvoiceProduct('+JSON.stringify(item)+','+JSON.stringify(products)+')?.id ?? null');
  assert.equal(match({name:'Outra descrição',unit:'G',barcode:catalog[0].barcode}),'fruit');
  assert.equal(match({name:'Maca Gala',unit:'G'}),'fruit');
  assert.equal(match({name:'Arroz',unit:'KG'}),null);
  assert.equal(match({name:'Arroz',unit:'SC'},[...catalog,{...catalog[1],id:'duplicate'}]),null);
});

test('fiscal preparation validates numeric and alphanumeric issuer CNPJ and strips extra data',()=>{
  const profile={uf:'MG',environment:'homologacao',issuer:'Emissor atual',legalName:'Loja de Teste',stateRegistration:'123456789'};
  const read=cnpj=>prepareStock({...snapshot([]),fiscal:{...profile,cnpj,consumerCpf:'123',token:'secret'}},empty,false).state.fiscal;
  assert.deepEqual(read('00.000.000/E08G-12'),{...profile,cnpj:'00000000E08G12'});
  assert.equal(read('11.222.333/0001-81').cnpj,'11222333000181');
  assert.throws(()=>read('11.222.333/0001-82'),/dígitos/);
});

test('manual fiscal issuers follow the establishment UF and the saved choice',()=>{
  assert.equal(new Set(fiscalUfs).size,27);
  assert.equal(fiscalUfs.filter(uf=>suggestedFiscalIssuer(uf).name==='Emissor Sebrae').length,25);
  assert.deepEqual(fiscalIssuerOptions('MG').map(option=>option.name),['Emissor Sebrae','Nota Fiscal Fácil','WLG Sistemas (API)']);
  assert.equal(configuredFiscalIssuer({uf:'MG',issuer:'WLG Sistemas (API)'}),null);
  assert.equal(configuredFiscalIssuer({uf:'MG',issuer:'Nota Fiscal Fácil'}).linkLabel,'Acessar orientações e app NFF');
  assert.equal(configuredFiscalIssuer({uf:'SP',issuer:'Nota Fiscal Fácil'}),null);
  assert.equal(suggestedFiscalIssuer('PR').name,'WLG Sistemas');
  assert.equal(suggestedFiscalIssuer('SC').name,'Nota Fiscal Fácil');
  assert.equal(configuredFiscalIssuer({uf:'MG',issuer:' emissor sebrae '}).name,'Emissor Sebrae');
  assert.equal(configuredFiscalIssuer({uf:'SC',issuer:'Emissor Sebrae'}),null);
  assert.equal(configuredFiscalIssuer({uf:'PR',issuer:'WLG Sistemas'}).name,'WLG Sistemas');
  assert.equal(configuredFiscalIssuer({uf:'SC',issuer:'Nota Fiscal Fácil'}).name,'Nota Fiscal Fácil');
  assert.equal(configuredFiscalIssuer({issuer:'Emissor Sebrae'}),null);
});
