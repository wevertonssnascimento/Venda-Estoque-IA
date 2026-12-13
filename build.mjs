import {cp,mkdir,readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';

const require=createRequire(import.meta.url);
const ocr='public/ocr';
await mkdir(join(ocr,'lang'),{recursive:true});
const dist=join(dirname(require.resolve('tesseract.js/package.json')),'dist');
for (const file of ['tesseract.min.js','worker.min.js']) await cp(join(dist,file),join(ocr,file));
const core=dirname(require.resolve('tesseract.js-core/package.json'));
for (const file of await readdir(core)) {
  if (/^tesseract-core.*\.wasm(?:\.js)?$/.test(file)) await cp(join(core,file),join(ocr,file));
}
const portuguese=require('@tesseract.js-data/por');
await cp(join(portuguese.langPath,'por.traineddata.gz'),join(ocr,'lang','por.traineddata.gz'));

const qr='public/qr';
await mkdir(qr,{recursive:true});
await cp(require.resolve('qrcode-generator'),join(qr,'qrcode.js'));
await cp(require.resolve('jsqr'),join(qr,'jsQR.js'));

const zxingPath=join(dirname(require.resolve('@zxing/library/package.json')),'umd','index.min.js');
await cp(zxingPath,join(qr,'zxing.min.js'));

const jsBarcodePath=join(dirname(require.resolve('jsbarcode/package.json')),'dist','barcodes','JsBarcode.code128.min.js');
await cp(jsBarcodePath,join(qr,'JsBarcode.code128.min.js'));
