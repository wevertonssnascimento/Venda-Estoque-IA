import {neon} from '@neondatabase/serverless';
import {randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {invoiceFile} from '../private/invoice-files.js';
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
  const action=req.query.action;
  const email=typeof body.email==='string' ? body.email.trim().toLowerCase() : '';
  const password=body.password;
  const token=(req.headers.cookie ?? '').match(/(?:^|;\s*)estoque_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session=digest(token ?? '');
  try {
    const connection=process.env.VENDA_ESTOQUE_DATABASE_URL || process.env.DATABASE_URL;
    if (!connection) return fail(res,503,'O banco de dados ainda não está configurado.');
    const sql=neon(connection);
    const getUser=async()=>token && (await sql`
      SELECT u.id,u.email,u.password_hash FROM estoque_sessions s
      JOIN estoque_users u ON u.id=s.user_id
      WHERE s.token=${session} AND s.expires_at>now() AND u.active`)[0];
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
    if (action==='app' && req.method==='GET') {
      const user=await getUser();
      if (!user) return res.redirect(302,'/');
      const html=await readFile(new URL('../private/app.html',import.meta.url),'utf8');
      return res.setHeader('Content-Type','text/html; charset=utf-8')
        .send(html.replace('<head>','<head><script>window.accountId='+JSON.stringify(user.id)+'</script>'));
    }
    if (action==='invoice-file' && req.method==='GET') return await invoiceFile(sql,req,res,await getUser());
    if (action==='inventory') return await inventory(sql,req,res,await getUser(),session,body);
    if (req.method!=='POST') return fail(res,405,'Método indisponível.');
    if (action==='logout') {
      await sql`DELETE FROM estoque_sessions WHERE token=${session}`;
      cookie(res,'',0);
      return res.json({ok:true});
    }
    const ip=String(req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0];
    if (action==='login') {
      if (!emailOk(email) || typeof password!=='string' || password.length>128) return fail(res,401,'Credenciais inválidas.');
      if (!(await limit(sql,'login:ip:'+ip,35)) || !(await limit(sql,'login:email:'+email,15))) return fail(res,429,'Tente mais tarde.');
      const [user]=await sql`SELECT id,email,password_hash,active FROM estoque_users WHERE email=${email}`;
      if (!(await verify(password,user?.password_hash)) || !user?.active) return fail(res,401,'Credenciais inválidas.');
      const value=randomBytes(32).toString('hex');
      const created=await sql`
        INSERT INTO estoque_sessions(token,user_id,expires_at)
        SELECT ${digest(value)}, id, now()+interval '7 days' FROM estoque_users
        WHERE id=${user.id} AND active AND password_hash=${user.password_hash}
        RETURNING token`;
      if (!created.length) return fail(res,401,'Credenciais inválidas.');
      cookie(res,value,age);
      return res.json({ok:true,admin:user.email===adminEmail,workspace:user.id});
    }
    if (action==='accept-invite') {
      const code=body.code;
      if (typeof code!=='string' || !/^[a-f0-9]{64}$/.test(code) || !passwordOk(password)) {
        return fail(res,400,'Confira o convite e escolha uma senha de pelo menos 12 caracteres.');
      }
      if (!(await limit(sql,'accept-invite:'+ip,30))) return fail(res,429,'Tente mais tarde.');
      const [account]=await sql`
        UPDATE estoque_users SET password_hash=${await hashPassword(password)},invite_token=NULL,
          invite_expires_at=NULL,activated_at=now()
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
      if (typeof body.old!=='string' || body.old.length>128 || !passwordOk(password) || !(await verify(body.old,user.password_hash))) {
        return fail(res,400,'Confira a senha atual e escolha uma nova com pelo menos 12 caracteres.');
      }
      const updated=await sql`
        WITH changed AS (
          UPDATE estoque_users SET password_hash=${await hashPassword(password)}
          WHERE id=${user.id} AND password_hash=${user.password_hash} RETURNING id
        ), revoked AS (
          DELETE FROM estoque_sessions WHERE user_id IN (SELECT id FROM changed)
        ) SELECT id FROM changed`;
      if (!updated.length) return fail(res,409,'A senha mudou. Entre novamente.');
      cookie(res,'',0);
      return res.json({ok:true});
    }
    if (user.email!==adminEmail) return fail(res,403,'Acesso exclusivo do administrador.');
    if (action==='admin-list') return res.json({users:await sql`
      SELECT id,email,active,invited_at,activated_at,invite_expires_at,sale_ref,
        CASE WHEN NOT active THEN 'suspended' WHEN password_hash<>'' THEN 'active'
             WHEN invite_expires_at>now() THEN 'pending' ELSE 'expired' END AS status,
        password_hash='' AS pending
      FROM estoque_users WHERE email<>${adminEmail} ORDER BY invited_at DESC NULLS LAST,email`});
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
      if (!passwordOk(password) || !emailOk(email) || email===adminEmail) return fail(res,400,'Confira o e-mail e a senha inicial de pelo menos 12 caracteres.');
      const created=await sql`
        INSERT INTO estoque_users(email,password_hash) VALUES(${email},${await hashPassword(password)})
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
             active=coalesce(${active},active) WHERE id=${body.id} AND email<>${adminEmail}
          AND (${action!=='admin-reset'} OR password_hash<>'') RETURNING id
        ), revoked AS (
          DELETE FROM estoque_sessions WHERE user_id IN (SELECT id FROM changed)
        ) SELECT id FROM changed`;
      if (!updated.length) return fail(res,404,'Cliente não encontrado.');
      return res.json({ok:true});
    }
    return fail(res,404,'Operação indisponível.');
  } catch (error) {
    console.error('Venda Estoque IA',action,error.code ?? error.name);
    return fail(res,503,'O serviço está temporariamente indisponível. Tente novamente.');
  }
}
