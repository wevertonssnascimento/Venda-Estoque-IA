export async function invoiceFile(sql,req,res,user) {
  if (!user) return res.status(401).json({error:'Sessão encerrada.'});
  const key=req.query.key;
  if (typeof key!=='string' || !/^\d{44}$/.test(key)) return res.status(400).json({error:'Chave inválida.'});
  const [file]=await sql`SELECT file_type,encode(content,'base64') AS base64 FROM estoque_invoice_files
    WHERE user_id=${user.id} AND invoice_key=${key}`;
  if (!file) return res.status(404).json({error:'O arquivo desta nota não está disponível.'});
  res.setHeader('Content-Type','application/octet-stream');
  res.setHeader('Content-Disposition','attachment; filename="nota-'+key+'.'+file.file_type+'"');
  return res.send(Buffer.from(file.base64,'base64'));
}

export function validInvoiceAsset(asset,invoices) {
  return asset && ['xml','jpg'].includes(asset.type) &&
    invoices.some(note=>note.key===asset.key && note.source===(asset.type==='xml'?'xml':'foto')) &&
    typeof asset.base64==='string' && asset.base64.length<=2666668 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(asset.base64) && Buffer.byteLength(asset.base64,'base64')<=2000000;
}
