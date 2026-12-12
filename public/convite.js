const code=location.hash.slice(1);
const form=document.getElementById('claim');
const message=document.getElementById('msg');
if (!/^[a-f0-9]{64}$/.test(code)) {
  form.hidden=true;
  message.textContent='Abra o link completo que você recebeu do vendedor.';
}
form.onsubmit=async event=>{
  event.preventDefault();
  const {password,confirm}=Object.fromEntries(new FormData(form));
  if(password!==confirm){
    message.textContent='As duas senhas precisam ser iguais.';
    return;
  }
  const submit=form.querySelector('button');
  submit.disabled=true;
  try {
    const response=await fetch('/api/auth?action=accept-invite',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,password})
    });
    const data=await response.json();
    if (!response.ok) throw Error(data.error||'Não foi possível ativar o acesso.');
    form.reset();
    form.hidden=true;
    history.replaceState(null,'','/convite.html');
    message.textContent='Acesso ativo. Entre com '+data.email+' e a senha que você definiu.';
  } catch(error) {
    message.textContent=error.message;
  } finally { submit.disabled=false; }
};
