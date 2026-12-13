import {neon} from '@neondatabase/serverless';
import {randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {invoiceFile} from '../private/invoice-files.js';
import {checkout} from '../private/checkout.js';
import {inventory} from '../private/stock.js';

const adminEmail='wevertonssnascimento@gmail.com';
const digest=value=>createHash('sha256').update(value).digest('hex');
const derive=promisify(scrypt);
const hashPassword=async password=>{
  const salt=randomBytes(16).toString('hex');
  return salt+':'+(await derive(password,salt,64)).toString('hex');
};
async function verify(password, stored) {
  const [,salt,key]=/^([a-f0-9]{32}):([a-f0-9]{128})$/.exec(stored ?? '') ?? [];
  const actual=await derive(password,salt ?? '0'.repeat(32),64);
  return Boolean(key && timingSafeEqual(actual,Buffer.from(key,'hex')));
}
const passwordOk=password=>typeof password==='string' && password.length>=12 && password.length<=128;
const emailOk=email=>email.length<=254 && /^\S+@\S+\.\S+$/.test(email);
const fail=(res,status,error)=>res.status(status).json({error});
const age=604800;
const cookie=(res,value,seconds)=>res.setHeader('Set-Cookie',
  'estoque_session='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+seconds);
async function sendResetEmail(email,link) {
  const key=process.env.RESEND_API_KEY, from=process.env.RESEND_FROM_EMAIL;
  if(!key || !from) throw Error('Recuperação por e-mail não está configurada no ambiente.');
  const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({from,to:[email],subject:'Recuperação de senha | Venda Estoque IA',html:`<div style="font-family:Arial,sans-serif;line-height:1.5"><h2>Recuperação de senha</h2><p>Recebemos uma solicitação para redefinir sua senha do Venda Estoque IA.</p><p><a href="${link}" style="background:#245bd5;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">Criar nova senha</a></p><p>Este link expira em 30 minutos e só pode ser usado uma vez. Se você não solicitou a alteração, ignore esta mensagem.</p></div>`})});
  if(!response.ok) throw Error('Não foi possível enviar o e-mail de recuperação.');
}
async function limit(sql,id,max) {
  const [result]=await sql`
    INSERT INTO estoque_limits VALUES(${digest(id)},1,now()+interval '15 minutes')
    ON CONFLICT(bucket) DO UPDATE SET
      attempts=CASE WHEN estoque_limits.expires_at<now() THEN 1 ELSE least(estoque_limits.attempts+1,10000) END,
      expires_at=CASE WHEN estoque_limits.expires_at<now() THEN now()+interval '15 minutes' ELSE estoque_limits.expires_at END
    RETURNING attempts`;
  return result.attempts<=max;
}
function requestOrigin(req) {
  try {
    const origin=new URL(req.headers.origin);
    return origin.host===req.headers.host && origin.protocol==='https:';
  } catch { return false; }
}
export default async function(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  if (req.method==='POST' && !requestOrigin(req)) return fail(res,403,'Origem inválida.');
  let body;
  try {
    body=typeof req.body==='string' ? JSON.parse(req.body) : req.body ?? {};
    if (!body || Array.isArray(body) || typeof body!=='object') throw Error();
  } catch { return fail(res,400,'Dados inválidos.'); }
  const action=typeof req.query.action==='string'?req.query.action:'';
  const email=typeof body.email==='string' ? body.email.trim().toLowerCase() : '';
  const password=body.password;
  const token=(req.headers.cookie ?? '').match(/(?:^|;\s*)estoque_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session=digest(token ?? '');
  try {
    const connection=process.env.VENDA_ESTOQUE_DATABASE_URL || process.env.DATABASE_URL;
    if (!connection) return fail(res,503,'O banco de dados ainda não está configurado.');
    const sql=neon(connection);
    const getUser=async()=>token && (await sql`
      SELECT u.id,u.email,u.password_hash,u.must_change_password,u.owner_id,u.operator_name FROM estoque_sessions s
      JOIN estoque_users u ON u.id=s.user_id LEFT JOIN estoque_users parent ON parent.id=u.owner_id
      WHERE s.token=${session} AND s.expires_at>now() AND u.active AND (u.owner_id IS NOT NULL OR u.mp_subscription_id IS NULL OR u.mp_subscription_status='authorized') AND (u.owner_id IS NULL OR parent.active AND (parent.mp_subscription_id IS NULL OR parent.mp_subscription_status='authorized'))`)[0];
    if (action==='login-brand' && req.method==='GET') {
      const workspace=req.query.workspace;
      if (typeof workspace!=='string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(workspace)) {
        return fail(res,404,'Empresa indisponível.');
      }
      const [row]=await sql`
        SELECT i.data->'brand'->>'name' AS name,i.data->'brand'->>'logo' AS logo
        FROM estoque_inventory i JOIN estoque_users u ON u.id=i.user_id WHERE u.id=${workspace} AND u.active`;
      if (!row) return fail(res,404,'Empresa indisponível.');
      const logo=typeof row.logo==='string' && row.logo.length<600000 &&
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(row.logo) ? row.logo : '';
      return res.json({name:typeof row.name==='string'?row.name.slice(0,80):'',logo});
    }
    if ((action==='app' || action==='subscribers') && req.method==='GET') {
      const user=await getUser();
      if (!user) return res.redirect(302,'/');
      if (user.must_change_password) return res.redirect(302,'/senha.html?primeiro=1');
      if (user.owner_id) return res.redirect(302,'/caixa.html');
      if (action==='subscribers') {
        if (user.email!==adminEmail) return fail(res,403,'Acesso exclusivo do administrador.');
        const panel=await readFile(new URL('../public/admin.html',import.meta.url),'utf8');
        return res.setHeader('Content-Type','text/html; charset=utf-8').send(panel);
      }
      const html=await readFile(new URL('../private/app.html',import.meta.url),'utf8');
      const adminTab=user.email===adminEmail?'<button type="button" class="secondary" id="subscribersTab">Painel de assinantes</button>':'';
      return res.setHeader('Content-Type','text/html; charset=utf-8')
        .send(html.replace('<head>','<head><script>window.accountId='+JSON.stringify(user.id)+';window.isAppAdmin='+JSON.stringify(user.email===adminEmail)+'</script>').replace('<!-- subscribers-tab -->',adminTab).replace('<script>\n\'use strict\';','<script src="/offline.js?v=1"></script><script>\n\'use strict\';').replace('</body>','<script src="/reports.js?v=2"></script><script src="/subscription.js?v=3"></script></body>'));
    }
    if (action==='subscription-link' && req.method==='POST') {
      const user=await getUser();
      if (!user || user.must_change_password) return fail(res,401,'Entre com sua senha definitiva para continuar.');
      const accountId=user.email===adminEmail && typeof body.id==='string' ? body.id : user.owner_id || user.id;
      const [account]=await sql`SELECT id,email,mp_subscription_status,mp_subscription_link FROM estoque_users WHERE id=${accountId} AND owner_id IS NULL AND active`;
      if (!account || account.email===adminEmail) return fail(res,404,'Conta de cliente não encontrada ou suspensa.');
      if (account.mp_subscription_status==='authorized') return fail(res,409,'Esta conta já possui assinatura ativa.');
      if (account.mp_subscription_status==='pending' && account.mp_subscription_link) return res.json({ok:true,email:account.email,status:'pending',url:account.mp_subscription_link});
      const accessToken=process.env.MERCADOPAGO_ACCESS_TOKEN;
      if (!accessToken) return fail(res,503,'A integração Mercado Pago não está configurada.');
      const appUrl=(process.env.APP_URL||'https://meu-estoque-ia.vercel.app').replace(/\/$/,'');
      const response=await fetch('https://api.mercadopago.com/preapproval',{
        method:'POST',
        headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},
        body:JSON.stringify({
          reason:'Venda Estoque IA - assinatura mensal',
          external_reference:account.id,
          payer_email:account.email,
          auto_recurring:{frequency:1,frequency_type:'months',transaction_amount:8.99,currency_id:'BRL'},
          back_url:appUrl+'/assinatura.html?retorno=1',
          notification_url:appUrl+'/api/mp-webhook',
          status:'pending'
        })
      });
      const subscription=await response.json().catch(()=>({}));
      if (!response.ok || typeof subscription.id!=='string' || typeof subscription.init_point!=='string') {
        console.error('Mercado Pago subscription create',response.status,subscription.message||subscription.error||'invalid response');
        return fail(res,response.status===403?424:502,response.status===403?'A conta Mercado Pago ainda não está habilitada para assinaturas recorrentes.':'Não foi possível gerar o link de assinatura.');
      }
      await sql`UPDATE estoque_users SET mp_subscription_id=${subscription.id},mp_subscription_status=${subscription.status||'pending'},mp_subscription_link=${subscription.init_point},mp_subscription_updated_at=now() WHERE id=${account.id}`;
      return res.json({ok:true,email:account.email,status:subscription.status||'pending',url:subscription.init_point});
    }
    if (action==='checkout') {
      const user=await getUser();
      if (!user || user.must_change_password) return fail(res,401,'Entre com sua senha definitiva para abrir o caixa.');
      return await checkout(sql,req,res,user,session,body);
    }
    if (action==='inventory' || action==='invoice-file' && req.method==='GET') {
      const user=await getUser();
      if (user?.must_change_password) return fail(res,403,'Altere a senha temporária para continuar.');
      if (user?.owner_id) return fail(res,403,'Seu acesso é exclusivo do caixa.');
      if (action==='invoice-file') return await invoiceFile(sql,req,res,user);
      return await inventory(sql,req,res,user,session,body);
    }
    if (req.method!=='POST') return fail(res,405,'Método indisponível.');
    if (action==='logout') {
      await sql`DELETE FROM estoque_sessions WHERE token=${session}`;
      cookie(res,'',0);
      return res.json({ok:true});
    }
    if (action==='request-reset') {
      if (!emailOk(email)) return fail(res,400,'Informe um e-mail válido.');
      if (!(await limit(sql,'reset:'+ip,8)) || !(await limit(sql,'reset-email:'+email,4))) return fail(res,429,'Tente novamente mais tarde.');
      const [account]=await sql`SELECT id,email FROM estoque_users WHERE email=${email} AND active`;
      if (account) {
        const raw=randomBytes(32).toString('hex');
        await sql`UPDATE estoque_users SET reset_token=${digest(raw)},reset_expires_at=now()+interval '30 minutes' WHERE id=${account.id}`;
        const base=(process.env.APP_URL||'https://meu-estoque-ia.vercel.app').replace(/\/$/,'');
        try { await sendResetEmail(account.email,base+'/redefinir.html?token='+encodeURIComponent(raw)); }
        catch(error) { console.error('Venda Estoque IA reset email',error.message); return fail(res,503,'O envio de e-mail ainda não está configurado.'); }
      }
      return res.json({ok:true,message:'Se o e-mail estiver cadastrado, o link de recuperação foi enviado. Confira também a pasta de spam.'});
    }
    if (action==='reset-password') {
      if (typeof body.token!=='string' || !/^[a-f0-9]{64}$/.test(body.token) || !passwordOk(password)) return fail(res,400,'Link inválido ou senha com menos de 12 caracteres.');
      const updated=await sql`WITH changed AS (UPDATE estoque_users SET password_hash=${await hashPassword(password)},reset_token=NULL,reset_expires_at=NULL,must_change_password=false WHERE reset_token=${digest(body.token)} AND reset_expires_at>now() AND active RETURNING id), revoked AS (DELETE FROM estoque_sessions WHERE user_id IN (SELECT id FROM changed)) SELECT id FROM changed`;
      if(!updated.length) return fail(res,410,'Link inválido, expirado ou já utilizado.');
      return res.json({ok:true});
    }
    const ip=String(req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0];
    if (action==='login') {
      if (!emailOk(email) || typeof password!=='string' || password.length>128) return fail(res,401,'Credenciais inválidas.');
      if (!(await limit(sql,'login:ip:'+ip,35)) || !(await limit(sql,'login:email:'+email,15))) return fail(res,429,'Tente mais tarde.');
      const [user]=await sql`SELECT u.id,u.email,u.password_hash,u.active,u.must_change_password,u.owner_id,
             u.mp_subscription_id,u.mp_subscription_status,u.mp_subscription_link,
             (u.owner_id IS NULL OR parent.active AND (parent.mp_subscription_id IS NULL OR parent.mp_subscription_status='authorized')) AS owner_active
        FROM estoque_users u LEFT JOIN estoque_users parent ON parent.id=u.owner_id WHERE u.email=${email}`;
      if (!(await verify(password,user?.password_hash)) || !user?.active || !user.owner_active) return fail(res,401,'Credenciais inválidas.');
      if (!user.owner_id && user.mp_subscription_id && user.mp_subscription_status!=='authorized') {
        return res.status(402).json({error:'Sua assinatura mensal ainda não está ativa. Conclua o pagamento pelo Mercado Pago.',billingUrl:user.mp_subscription_link||null});
      }
      const value=randomBytes(32).toString('hex');
      const created=await sql`
        INSERT INTO estoque_sessions(token,user_id,expires_at)
        SELECT ${digest(value)}, id, now()+interval '7 days' FROM estoque_users
        WHERE id=${user.id} AND active AND password_hash=${user.password_hash}
        RETURNING token`;
      if (!created.length) return fail(res,401,'Credenciais inválidas.');
      cookie(res,value,age);
      return res.json({ok:true,admin:user.email===adminEmail,workspace:user.owner_id||user.id,mustChange:user.must_change_password,cashier:Boolean(user.owner_id)});
    }
    if (action==='accept-invite') {
      const code=body.code;
      if (typeof code!=='string' || !/^[a-f0-9]{64}$/.test(code) || !passwordOk(password)) {
        return fail(res,400,'Confira o convite e escolha uma senha de pelo menos 12 caracteres.');
      }
      if (!(await limit(sql,'accept-invite:'+ip,30))) return fail(res,429,'Tente mais tarde.');
      const [account]=await sql`
        UPDATE estoque_users SET password_hash=${await hashPassword(password)},invite_token=NULL,
          invite_expires_at=NULL,activated_at=now(),must_change_password=false
        WHERE invite_token=${digest(code)} AND invite_expires_at>now() AND active AND password_hash=''
        RETURNING email`;
      if (!account) return fail(res,410,'Convite expirado, usado ou suspenso. Solicite um novo link ao vendedor.');
      return res.json({ok:true,email:account.email});
    }
    if (action==='setup-admin') {
      if (!(await limit(sql,'setup:'+ip,10))) return fail(res,429,'Tente mais tarde.');
      const expected=process.env.ESTOQUE_SETUP_HASH ?? '';
      const code=body.code;
      if (!/^[a-f0-9]{64}$/.test(expected) || !passwordOk(password) || typeof code!=='string' || code.length>128
        || !timingSafeEqual(Buffer.from(digest(code)),Buffer.from(expected))
        || !(Date.parse(process.env.ESTOQUE_SETUP_EXPIRES)>Date.now())) return fail(res,403,'Código inválido ou expirado.');
      const created=await sql`
        INSERT INTO estoque_users(email,password_hash) VALUES(${adminEmail},${await hashPassword(password)})
        ON CONFLICT(email) DO NOTHING RETURNING id`;
      if (!created.length) return fail(res,409,'O administrador já está cadastrado.');
      return res.json({ok:true});
    }
    const user=await getUser();
    if (!user) return fail(res,401,'Sessão encerrada. Entre novamente.');
    if (action==='password') {
      if (!(await limit(sql,'password:'+user.id,10))) return fail(res,429,'Tente mais tarde.');
      if (typeof body.old!=='string' || body.old.length>128 || !passwordOk(password) || body.old===password || !(await verify(body.old,user.password_hash))) {
        return fail(res,400,'Confira a senha atual e escolha uma senha diferente com pelo menos 12 caracteres.');
      }
      const updated=await sql`
        WITH changed AS (
          UPDATE estoque_users SET password_hash=${await hashPassword(password)},activated_at=COALESCE(activated_at,CASE WHEN must_change_password THEN now() END),must_change_password=false
          WHERE id=${user.id} AND password_hash=${user.password_hash} RETURNING id
        ), revoked AS (
          DELETE FROM estoque_sessions WHERE user_id IN (SELECT id FROM changed)
        ) SELECT id FROM changed`;
      if (!updated.length) return fail(res,409,'A senha mudou. Entre novamente.');
      cookie(res,'',0);
      return res.json({ok:true});
    }
    if (user.must_change_password) return fail(res,403,'Altere a senha temporária para continuar.');
    if (action.startsWith('cashier-')) {
      if (user.owner_id) return fail(res,403,'Acesso exclusivo do proprietário da empresa.');
      if (action==='cashier-list') return res.json({users:await sql`
        SELECT id,email,operator_name,active,must_change_password FROM estoque_users WHERE owner_id=${user.id}
        ORDER BY operator_name,email`});
      if (action==='cashier-create') {
        const name=typeof body.name==='string'?body.name.trim():'';
        if (!name || name.length>80 || !emailOk(email) || email===adminEmail || !passwordOk(password)) {
          return fail(res,400,'Confira o nome, o e-mail e a senha temporária de pelo menos 12 caracteres.');
        }
        const created=await sql`
          INSERT INTO estoque_users(email,password_hash,owner_id,operator_name,must_change_password,operator_slot)
          SELECT ${email},${await hashPassword(password)},${user.id},${name},true,available.slot
          FROM (SELECT (SELECT min(slot) FROM generate_series(1,4) AS free(slot) WHERE NOT EXISTS (SELECT 1 FROM estoque_users occupied WHERE occupied.owner_id=${user.id} AND occupied.active AND occupied.operator_slot=free.slot)) AS slot) available WHERE available.slot IS NOT NULL
          ON CONFLICT DO NOTHING RETURNING id`;
        if (!created.length) return fail(res,409,'Limite de quatro operadores ativos atingido ou e-mail já cadastrado. Atualize a lista e confira.');
        return res.json({ok:true});
      }
      if (action==='cashier-update') {
        const mode=body.mode;
        if (typeof body.id!=='string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.id)
          || !['suspend','release','reset'].includes(mode) || mode==='reset'&&!passwordOk(password)) {
          return fail(res,400,'Confira os dados do operador.');
        }
        const active=mode==='reset'?null:mode==='release';
        const newHash=mode==='reset'?await hashPassword(password):null;
        const changed=await sql`
          WITH changed AS (
            UPDATE estoque_users AS operator SET active=coalesce(${active},operator.active),password_hash=coalesce(${newHash},operator.password_hash),
              operator_slot=CASE WHEN ${mode==='release'} AND NOT operator.active THEN available.slot ELSE operator.operator_slot END,
              must_change_password=CASE WHEN ${mode==='reset'} THEN true ELSE operator.must_change_password END
            FROM (SELECT (SELECT min(slot) FROM generate_series(1,4) AS free(slot) WHERE NOT EXISTS (SELECT 1 FROM estoque_users occupied WHERE occupied.owner_id=${user.id} AND occupied.active AND occupied.operator_slot=free.slot)) AS slot) available
            WHERE operator.id=${body.id} AND operator.owner_id=${user.id}
              AND (${mode!=='release'} OR operator.active OR available.slot IS NOT NULL) RETURNING operator.id
          ), revoked AS (
            DELETE FROM estoque_sessions WHERE user_id IN (SELECT id FROM changed)
          ) SELECT id FROM changed`;
        if (!changed.length) return fail(res,409,'Operador indisponível ou limite de quatro operadores ativos atingido.');
        return res.json({ok:true});
      }
    }
    if (user.owner_id) return fail(res,403,'Seu acesso é exclusivo do caixa.');
    if (user.email!==adminEmail) return fail(res,403,'Acesso exclusivo do administrador.');
    if (action==='admin-list') return res.json({users:await sql`
      SELECT id,email,active,invited_at,activated_at,invite_expires_at,sale_ref,
        mp_subscription_status,mp_subscription_updated_at,
        CASE WHEN NOT active THEN 'suspended' WHEN must_change_password THEN 'password' WHEN password_hash<>'' THEN 'active'
             WHEN invite_expires_at>now() THEN 'pending' ELSE 'expired' END AS status,
        password_hash='' AS pending
      FROM estoque_users WHERE owner_id IS NULL AND email<>${adminEmail} ORDER BY invited_at DESC NULLS LAST,email`});
    if (action==='admin-invite' || action==='admin-reinvite') {
      const saleRef=typeof body.saleRef==='string' ? body.saleRef.trim() : '';
      if (!emailOk(email) || email===adminEmail || saleRef.length>100) return fail(res,400,'Confira o e-mail e a referência da venda.');
      const code=randomBytes(32).toString('hex');
      const codeHash=digest(code);
      const accounts=action==='admin-invite' ? await sql`
        INSERT INTO estoque_users(email,password_hash,invite_token,invite_expires_at,invited_at,sale_ref)
        VALUES(${email},'',${codeHash},now()+interval '7 days',now(),${saleRef})
        ON CONFLICT(email) DO NOTHING RETURNING id,invite_expires_at` : await sql`
        UPDATE estoque_users SET invite_token=${codeHash},invite_expires_at=now()+interval '7 days'
        WHERE email=${email} AND email<>${adminEmail} AND active AND password_hash=''
        RETURNING id,invite_expires_at`;
      if (!accounts.length) return fail(res,409,action==='admin-invite'?'Este e-mail já consta no painel.':'Convite indisponível. Confira se o cadastro está pendente e liberado.');
      return res.json({code,expiresAt:accounts[0].invite_expires_at});
    }
    if (action==='create') {
      if (!passwordOk(password) || !emailOk(email) || email===adminEmail ||
          (body.saleRef!=null && (typeof body.saleRef!=='string' || body.saleRef.trim().length>100))) return fail(res,400,'Confira o e-mail e a senha inicial de pelo menos 12 caracteres.');
      const created=await sql`
        INSERT INTO estoque_users(email,password_hash,must_change_password,sale_ref)
        VALUES(${email},${await hashPassword(password)},true,${body.saleRef?.trim() || ''})
        ON CONFLICT(email) DO NOTHING RETURNING id`;
      if (!created.length) return fail(res,409,'Este e-mail já está cadastrado.');
      return res.json({ok:true});
    }
    if (['admin-block','admin-enable','admin-reset'].includes(action)) {
      if (typeof body.id!=='string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.id)) return fail(res,400,'Cliente inválido.');
      if (action==='admin-reset' && !passwordOk(password)) return fail(res,400,'Informe uma senha com pelo menos 12 caracteres.');
      const newHash=action==='admin-reset' ? await hashPassword(password) : null;
      const active=action==='admin-reset' ? null : action==='admin-enable';
      const updated=await sql`
        WITH changed AS (
          UPDATE estoque_users SET password_hash=coalesce(${newHash},password_hash),
             active=coalesce(${active},active),must_change_password=CASE WHEN ${action==='admin-reset'} THEN true ELSE must_change_password END WHERE id=${body.id} AND owner_id IS NULL AND email<>${adminEmail}
          AND (${action!=='admin-reset'} OR password_hash<>'') RETURNING id
        ), revoked AS (
          DELETE FROM estoque_sessions WHERE user_id IN (SELECT id FROM changed)
        ) SELECT id FROM changed`;
      if (!updated.length) return fail(res,404,'Cliente não encontrado.');
      return res.json({ok:true});
    }
    return fail(res,404,'Operação indisponível.');
  } catch (error) {
    if (action==='cashier-update' && error.code==='23505') return fail(res,409,'A vaga mudou. Atualize a lista de operadores.');
    console.error('Venda Estoque IA',action,error.code ?? error.name);
    return fail(res,503,'O serviço está temporariamente indisponível. Tente novamente.');
  }
}
