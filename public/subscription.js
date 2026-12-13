(() => {
  const nav=document.getElementById('nav');
  if (!nav) return;
  const isAdmin=window.isAppAdmin===true;
  const panel=document.createElement('section');
  panel.setAttribute('aria-labelledby','subscriptionTitle');
  panel.innerHTML=isAdmin?"<h2 id=\"subscriptionTitle\">Assinaturas de clientes</h2><p>A conta de administrador não precisa de assinatura. Para gerar ou acompanhar cobranças, use o <strong>Painel de assinantes</strong>.</p>":"<h2 id=\"subscriptionTitle\">Assinatura do aplicativo</h2><p>Plano mensal Venda Estoque IA: <strong>R$ 8,99 por mês</strong>, com pagamento recorrente pelo Mercado Pago.</p><button type=\"button\" id=\"subscriptionButton\">Assinar ou atualizar pagamento</button><p id=\"subscriptionStatus\" role=\"status\"></p>";
  nav.after(panel);
  if (isAdmin) return;
  const button=panel.querySelector('#subscriptionButton');
  const status=panel.querySelector('#subscriptionStatus');
  button.addEventListener('click',async()=>{
    button.disabled=true;
    status.textContent='Preparando o checkout seguro do Mercado Pago…';
    try {
      const response=await fetch('/api/auth?action=subscription-link',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      const result=await response.json();
      if(!response.ok) throw Error(result.error||'Não foi possível abrir o checkout.');
      location.assign(result.url);
    } catch(error) {
      status.textContent=error.message;
      button.disabled=false;
    }
  });
})();

