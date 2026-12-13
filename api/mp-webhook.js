import {neon} from '@neondatabase/serverless';
import {createHmac,timingSafeEqual} from 'node:crypto';

function fail(res,status){return res.status(status).json({ok:false});}
function dataId(req) {
  const query=req.query||{};
  const value=query['data.id'] ?? (typeof query.data==='object'?query.data?.id:null) ?? req.body?.data?.id;
  return typeof value==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(value)?value:'';
}
function validSignature(req,id,secret) {
  const signature=String(req.headers['x-signature']||'');
  const requestId=String(req.headers['x-request-id']||'');
  const parts=Object.fromEntries(signature.split(',').map(part=>part.trim().split('=')));
  if (!parts.ts || !/^[a-f0-9]{64}$/i.test(parts.v1||'') || !requestId || !id) return false;
  const manifest=`id:${id};request-id:${requestId};ts:${parts.ts};`;
  const expected=createHmac('sha256',secret).update(manifest).digest();
  const supplied=Buffer.from(parts.v1,'hex');
  return supplied.length===expected.length && timingSafeEqual(supplied,expected);
}

export default async function(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (req.method!=='POST') return fail(res,405);
  const secret=process.env.MERCADOPAGO_WEBHOOK_SECRET;
  const token=process.env.MERCADOPAGO_ACCESS_TOKEN;
  const connection=process.env.VENDA_ESTOQUE_DATABASE_URL||process.env.DATABASE_URL;
  const id=dataId(req);
  if (!secret || !token || !connection || !validSignature(req,id,secret)) return fail(res,401);
  const topic=req.body?.type ?? req.query?.type;
  if (topic && topic!=='subscription_preapproval' && topic!=='subscription_authorized_payment') {
    return res.status(200).json({ok:true});
  }
  const headers={Authorization:'Bearer '+token};
  try {
    let subscriptionId=id;
    if (topic==='subscription_authorized_payment') {
      const chargeResponse=await fetch('https://api.mercadopago.com/authorized_payments/'+encodeURIComponent(id),{headers});
      if (!chargeResponse.ok) return fail(res,502);
      const charge=await chargeResponse.json();
      if (typeof charge.preapproval_id!=='string' || !/^[A-Za-z0-9_-]{1,100}$/.test(charge.preapproval_id)) {
        return fail(res,400);
      }
      subscriptionId=charge.preapproval_id;
    }
    const response=await fetch('https://api.mercadopago.com/preapproval/'+encodeURIComponent(subscriptionId),{headers});
    if (!response.ok) return fail(res,502);
    const subscription=await response.json();
    if (typeof subscription.external_reference!=='string' || typeof subscription.status!=='string') return fail(res,400);
    const sql=neon(connection);
    await sql`UPDATE estoque_users SET mp_subscription_status=${subscription.status},mp_subscription_updated_at=now()
      WHERE id=${subscription.external_reference} AND mp_subscription_id=${subscription.id} AND owner_id IS NULL`;
    return res.status(200).json({ok:true});
  } catch(error) {
    console.error('Mercado Pago webhook',error.code||error.name);
    return fail(res,503);
  }
}

