function barcodeProduct(products,value) {
  const code=String(value??'').trim();
  const exact=products.find(product=>product.barcode&&product.barcode===code);
  if(exact)return exact;
  if(!/^[0-9]{8}$|^[0-9]{12,14}$/.test(code))return null;
  const candidates=products.filter(product=>/^[0-9]{8}$|^[0-9]{12,14}$/.test(product.barcode||'')&&product.barcode.padStart(14,'0')===code.padStart(14,'0'));
  return candidates.length===1?candidates[0]:null;
}
function readRetailBarcode(frame,zxing,reader) {
  const gray=new Uint8ClampedArray(frame.width*frame.height);
  for(let index=0;index<gray.length;index++){
    const offset=index*4;
    gray[index]=(frame.data[offset]+2*frame.data[offset+1]+frame.data[offset+2])>>2;
  }
  try {
    const source=new zxing.RGBLuminanceSource(gray,frame.width,frame.height);
    const binary=new zxing.BinaryBitmap(new zxing.HybridBinarizer(source));
    const result=reader.decodeWithState(binary);
    const code=result.getText();
    return /^[0-9]{4,32}$/.test(code)?code:null;
  }catch(error){
    if((typeof zxing.ReaderException==='function' && error instanceof zxing.ReaderException) || ['NotFoundException','FormatException','ChecksumException'].includes(error?.name))return null;
    throw error;
  }
}
const qrPayload=id=>'venda-estoque:1:'+id;
const qrProduct=text=>/^venda-estoque:1:([\w-]{1,96})$/.exec(text)?.[1] ?? null;
function bindProductQr({selectProduct,getProduct,getBarcodeProduct,onUnknownBarcode}) {
  const scanner=document.getElementById('qrScanner');
  const camera=document.getElementById('qrVideo');
  const status=document.getElementById('qrStatus');
  const label=document.getElementById('qrLabel');
  const unknown=document.getElementById('registerScannedBarcode');
  const scanCanvas=document.createElement('canvas');
  const context=scanCanvas.getContext('2d',{willReadFrequently:true});
  let stream, timer, scanGeneration=0, barcodeReader;
  const scripts=new Map();
  function stopCamera() {
    clearTimeout(timer);
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;
    camera.srcObject=null;
    camera.hidden=true;
  }
  function closeScanner() {
    scanGeneration++;
    stopCamera();
    scanner.hidden=true;
    unknown.hidden=true;
  }
  function loadScript(src){
    if(!scripts.has(src)){
      scripts.set(src,new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src=src;
        script.onload=resolve;
        script.onerror=()=>{script.remove();scripts.delete(src);reject(Error('Biblioteca de leitura indisponível. Tente novamente.'))};
        document.head.append(script);
      }));
    }
    return scripts.get(src);
  }
  const libraries=()=>Promise.all(['/qr/jsQR.js','/qr/zxing.min.js'].map(loadScript));
  function prepareReader(){
    if(barcodeReader)return;
    const ZXing=window.ZXing;
    const formats=['EAN_13','EAN_8','UPC_A','UPC_E','ITF','CODE_128'].map(type=>ZXing.BarcodeFormat[type]);
    barcodeReader=new ZXing.MultiFormatReader();
    barcodeReader.setHints(new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS,formats]]));
  }
  function decode(image,width,height) {
    prepareReader();
    if (!width || !height) return false;
    const scale=Math.min(1,900/Math.max(width,height));
    scanCanvas.width=Math.max(1,Math.round(width*scale));
    scanCanvas.height=Math.max(1,Math.round(height*scale));
    context.drawImage(image,0,0,scanCanvas.width,scanCanvas.height);
    const pixels=context.getImageData(0,0,scanCanvas.width,scanCanvas.height);
    const result=window.jsQR(pixels.data,pixels.width,pixels.height);
    const qrId=result&&qrProduct(result.data);
    if (qrId) {
      const product=getProduct(qrId);
      if (!product) {status.textContent='Este QR não corresponde a um produto desta empresa.';return false}
      closeScanner();selectProduct(product);return true;
    }
    const barcode=result&&/^[0-9]{4,32}$/.test(result.data)?result.data:readRetailBarcode(pixels,window.ZXing,barcodeReader);
    if(!barcode)return false;
    const product=getBarcodeProduct(barcode);
    if(product){closeScanner();selectProduct(product);return true}
    stopCamera();
    status.textContent='Código '+barcode+' ainda não cadastrado.';
    unknown.hidden=false;
    unknown.onclick=()=>{closeScanner();onUnknownBarcode(barcode)};
    return true;

  }
  document.getElementById('scanQr').onclick=async()=>{
    const generation=++scanGeneration;
    stopCamera();
    scanner.hidden=false;
    unknown.hidden=true;
    status.textContent='Abrindo a câmera…';
    try {
      await libraries();
      if (generation!==scanGeneration) return;
      if (!navigator.mediaDevices?.getUserMedia) throw Error('Câmera indisponível. Selecione uma foto do código.');
      const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      if (generation!==scanGeneration) {acquired.getTracks().forEach(track=>track.stop());return}
      stream=acquired;
      camera.srcObject=stream;
      camera.hidden=false;
      await camera.play();
      if (generation!==scanGeneration) return;
      status.textContent='Aponte a câmera para o QR ou código de barras do produto.';
      const scan=()=>{
        if (!stream || generation!==scanGeneration) return;
        try {if (!decode(camera,camera.videoWidth,camera.videoHeight)) timer=setTimeout(scan,180)}
        catch(error){stopCamera();status.textContent=error.message||'Falha na leitura. Tente uma foto.'}
      };
      scan();
    } catch(error) {
      if(generation!==scanGeneration) return;
      stopCamera();
      status.textContent='Não foi possível usar a câmera. Confira a permissão ou selecione uma foto do código.';
    }
  };
  document.getElementById('qrImage').onchange=async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if (!file) return;
    const generation=++scanGeneration;
    stopCamera();unknown.hidden=true;
    let image;
    try {
      await libraries();
      if(generation!==scanGeneration) return;
      image=await createImageBitmap(file);
      if (generation===scanGeneration && !decode(image,image.width,image.height)) {
        status.textContent='Nenhum produto reconhecido na imagem.';
      }
    } catch(error) {if(generation===scanGeneration) status.textContent=error.message}
    finally {image?.close()}
  };
  document.getElementById('closeQrScanner').onclick=closeScanner;
  window.addEventListener('pagehide',closeScanner);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)closeScanner()});
  document.getElementById('closeQrLabel').onclick=()=>label.close();
  document.getElementById('printQr').onclick=()=>window.print();
  document.getElementById('downloadQr').onclick=()=>{
    const link=document.createElement('a');
    link.download='produto-'+(label.dataset.sku||'etiqueta').replace(/[^a-z0-9_-]/gi,'-')+'.png';
    link.href=document.getElementById('qrCanvas').toDataURL('image/png');
    link.click();
  };
  return {closeScanner,showLabel:async product=>{
    try {
      await loadScript('/qr/qrcode.js');
      const code=window.qrcode(0,'M');
      code.addData(qrPayload(product.id));
      code.make();
      const canvas=document.getElementById('qrCanvas');
      const size=code.getModuleCount(),scale=9,margin=4;
      canvas.width=canvas.height=(size+margin*2)*scale;
      const draw=canvas.getContext('2d');
      draw.fillStyle='white';
      draw.fillRect(0,0,canvas.width,canvas.height);
      draw.fillStyle='black';
      for(let row=0;row<size;row++){
        for(let column=0;column<size;column++){
          if(code.isDark(row,column))draw.fillRect((column+margin)*scale,(row+margin)*scale,scale,scale);
        }
      }
      document.getElementById('qrProductName').textContent=product.name;
      document.getElementById('qrProductSku').textContent=product.sku;
      label.dataset.sku=product.sku;
      if(!label.open) label.showModal();
    } catch(error) {document.getElementById('syncStatus').textContent=error.message}
  }};
}
