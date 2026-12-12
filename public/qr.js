const qrPayload=id=>'venda-estoque:1:'+id;
const qrProduct=text=>/^venda-estoque:1:([\w-]{1,96})$/.exec(text)?.[1] ?? null;
function bindProductQr({selectProduct,getProduct}) {
  const scanner=document.getElementById('qrScanner');
  const camera=document.getElementById('qrVideo');
  const status=document.getElementById('qrStatus');
  const label=document.getElementById('qrLabel');
  const scanCanvas=document.createElement('canvas');
  const context=scanCanvas.getContext('2d',{willReadFrequently:true});
  let stream, timer, scanGeneration=0, pendingLib;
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
  }
  async function libraries() {
    pendingLib ??= Promise.all(['/qr/qrcode.js','/qr/jsQR.js'].map(src=>new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src=src;
      script.onload=resolve;
      script.onerror=()=>{script.remove();reject(Error('Leitor QR indisponível. Tente novamente.'))};
      document.head.append(script);
    }))).catch(error=>{pendingLib=null;throw error});
    return pendingLib;
  }
  function decode(image,width,height) {
    if (!width || !height) return false;
    const scale=Math.min(1,900/Math.max(width,height));
    scanCanvas.width=Math.max(1,Math.round(width*scale));
    scanCanvas.height=Math.max(1,Math.round(height*scale));
    context.drawImage(image,0,0,scanCanvas.width,scanCanvas.height);
    const pixels=context.getImageData(0,0,scanCanvas.width,scanCanvas.height);
    const result=window.jsQR(pixels.data,pixels.width,pixels.height);
    if (!result) return false;
    const product=getProduct(qrProduct(result.data));
    if (!product) {
      status.textContent='Este QR não corresponde a um produto desta empresa.';
      return false;
    }
    closeScanner();
    selectProduct(product);
    return true;
  }
  document.getElementById('scanQr').onclick=async()=>{
    const generation=++scanGeneration;
    stopCamera();
    scanner.hidden=false;
    status.textContent='Abrindo a câmera…';
    try {
      await libraries();
      if (generation!==scanGeneration) return;
      if (!navigator.mediaDevices?.getUserMedia) throw Error('Câmera indisponível. Selecione uma foto do QR.');
      const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      if (generation!==scanGeneration) {acquired.getTracks().forEach(track=>track.stop());return}
      stream=acquired;
      camera.srcObject=stream;
      camera.hidden=false;
      await camera.play();
      if (generation!==scanGeneration) return;
      status.textContent='Aponte a câmera para a etiqueta do produto.';
      const scan=()=>{
        if (!stream || generation!==scanGeneration) return;
        if (!decode(camera,camera.videoWidth,camera.videoHeight)) timer=setTimeout(scan,180);
      };
      scan();
    } catch(error) {
      if(generation!==scanGeneration) return;
      stopCamera();
      status.textContent='Não foi possível usar a câmera. Confira a permissão ou selecione uma foto do QR.';
    }
  };
  document.getElementById('qrImage').onchange=async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if (!file) return;
    const generation=++scanGeneration;
    stopCamera();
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
      await libraries();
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
