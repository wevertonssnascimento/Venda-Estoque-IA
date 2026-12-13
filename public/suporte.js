(() => {
  const topics=[
    {label:'Leitor óptico no Caixa',terms:['leitor optico','leitor usb','leitor bluetooth','leitor','optico','usb','bluetooth','teclado','enter','dispositivo optico','scanner de mesa'],
      answer:'O Caixa aceita leitores USB ou Bluetooth configurados como teclado. Clique no campo Código de barras, SKU ou nome e escaneie a etiqueta. Se o leitor enviar Enter, o item cadastrado entra no carrinho se houver estoque. Se apenas preencher o campo, pressione Enter ou clique em Localizar. Se nada aparecer, teste o leitor no Bloco de Notas e confira o modo teclado.',
      url:'/caixa.html#itemSearch',link:'Abrir busca do Caixa'},
    {label:'Câmera do Caixa',terms:['ler codigo de barras','camera do caixa','camera','falha na leitura','permissao da camera','camera do celular'],
      answer:'Em Caixa, toque em Ler código de barras perto de Localizar. Permita o acesso à câmera e aponte para a etiqueta. Se o código não for encontrado, confira o cadastro do produto. Se a câmera estiver indisponível, confira a permissão do navegador ou digite o código.',
      url:'/caixa.html#itemSearch',link:'Abrir busca do Caixa'},
    {label:'Pagamento na maquininha',terms:['maquininha','maquina de cartao','maquina','terminal de cartao','mercado pago point','tef','cobrar automaticamente','integrar pagamento'],
      answer:'Confira o total no Caixa, digite o valor na maquininha e aguarde a aprovação. Registre Crédito ou Débito no Caixa e finalize a venda. O envio automático do valor e o retorno da aprovação dependem de uma integração com a marca e o modelo do terminal, ainda pendente no app.',
      url:'/caixa.html#payment',link:'Abrir pagamento no Caixa'},
    {label:'Acesso e senha',terms:['login','entrar','acesso','senha','primeiro','temporaria','esqueci','bloqueado'],
      answer:'Entre com o e-mail da sua conta. Se recebeu uma senha temporária, use-a no primeiro acesso e defina outra senha antes de continuar. Se esqueceu a senha ou a conta está suspensa, fale com quem criou seu acesso.',url:'/',link:'Abrir entrada'},
    {label:'Operadores de caixa',terms:['operador','operadores','usuario caixa','funcionario','vagas','limite','suspender operador'],
      answer:'Na conta da empresa, abra Caixa e vá até Operadores de caixa. Crie a conta com nome, e-mail e senha temporária. Você pode manter até quatro operadores ativos. Suspender encerra a sessão e libera uma vaga.',url:'/caixa.html#operatorsPanel',link:'Abrir caixa'},
    {label:'Registrar venda no caixa',terms:['caixa','carrinho','troco','pagamento','desconto','espera','dividido','pix','debito','credito','comprovante','pdv','venda'],
      answer:'Em Caixa, escaneie o código de barras ou procure o item pelo nome ou SKU. Ajuste as quantidades, aplique desconto se necessário e escolha uma ou duas formas de pagamento. Use Colocar em espera se precisar atender o próximo cliente. O estoque é atualizado e a venda aparece no histórico do dia.',url:'/caixa.html',link:'Abrir caixa'},
    {label:'Unidades de medida',terms:['unidades de medida','cadastrar unidade','sigla','bandeja','unidade personalizada'],
      answer:'Abra Personalizar e vá até Unidades de medida. Informe uma sigla de 2 a 10 letras e números e um nome. A opção fica disponível ao cadastrar um produto.',tab:'custom',link:'Abrir Personalizar'},
    {label:'Cadastrar produtos',terms:['produto','cadastrar','cadastro','sku','categoria','peso','unidade'],
      answer:'Em Produtos e estoque, informe nome, categoria, unidade, custo, preço e saldo inicial. Se tiver um código de barras ou local no estoque, informe também. Revise e confirme para gerar o SKU.',tab:'products',link:'Abrir produtos'},
    {label:'Escanear QR ou código de barras',terms:['qr','etiqueta','scanner','escanear','barras','camera','leitor'],
      answer:'Em Produtos e estoque, use QR ou Código de barras ao lado do item para imprimir a etiqueta. Se estiver sem código de barras, gere um código interno. Em Vendas e compras, toque em Ler QR ou código de barras e aponte a câmera. Se o código for novo, abra o cadastro com o número preenchido.',tab:'products',link:'Abrir inventário'},
    {label:'Entrada e nota fiscal',terms:['nota','fiscal','xml','foto','fornecedor','compra','entrada','receber'],
      answer:'Em Vendas e compras, registre Compra / reposição com quantidade e fornecedor. Em Produtos e estoque, abra Entrada por nota fiscal para enviar o XML ou uma foto. Confira itens, valores e lotes antes de aprovar.',tab:'moves',link:'Abrir movimentações'},
    {label:'Lotes e validade',terms:['lote','lotes','validade','vencido','vencimento','avencer','perda'],
      answer:'Ative Controlar por lote no cadastro. Nas entradas, informe lote e validade quando houver. O caixa usa os lotes válidos mais próximos do vencimento. Para retirar um lote vencido, abra o alerta e confira a baixa por perda.',tab:'dashboard',link:'Abrir avisos de validade'},
    {label:'Alertas e reposição',terms:['alerta','repor','reposicao','zerado','abaixo','minimo','custo','prioridade'],
      answer:'Em Visão geral, consulte Ações prioritárias. Os alertas mostram lotes vencidos ou a vencer, estoque zerado ou baixo e preços abaixo do custo. Toque no alerta para revisar o produto ou a movimentação.',tab:'dashboard',link:'Abrir Visão geral'},
    {label:'Filtros e indicadores',terms:['dashboard','faturamento','funil','indicador','filtro','graficos','resultado'],
      answer:'Em Visão geral, selecione período, categoria e produto. O funil compara produtos cadastrados, movimentados e vendidos no período. Os alertas operacionais continuam mostrando o estoque atual.',tab:'dashboard',link:'Abrir Visão geral'},
    {label:'Perfil da loja e logo',terms:['perfil','segmento','mercearia','acougue','supermercado','deposito','material','logo','marca','personalizar'],
      answer:'Em Personalizar, selecione o perfil da operação para receber sugestões de categorias e ajustar os avisos de validade. Em Identidade da sua empresa, salve nome e logo. Copie o link personalizado para abrir a entrada com a marca em outro aparelho.',tab:'custom',link:'Abrir Personalizar'},
    {label:'Convites e assinantes',terms:['convite','assinante','assinantes','mercado livre','cliente','acesso manual','ativar'],
      answer:'Na Administração, gere um link de convite ou crie um acesso manual com senha temporária. O painel mostra a etapa de cada cliente e permite suspender, liberar ou redefinir a senha.',url:'/admin.html',link:'Abrir Administração'},
    {label:'Instalar no celular',terms:['instalar','pwa','baixar','celular','android','iphone','atalho'],
      answer:'No Android, abra o app no Chrome e use Instalar aplicativo ou Adicionar à tela inicial. No iPhone, abra no Safari e escolha Compartilhar e Adicionar à Tela de Início.',url:'/',link:'Abrir entrada'},
    {label:'Backup e relatórios',terms:['backup','exportar','csv','restaurar','relatorio','json'],
      answer:'Em Ferramentas, exporte as movimentações em CSV ou salve um backup JSON. Confira a conta e guarde uma cópia do estoque atual antes de confirmar uma restauração.',tab:'tools',link:'Abrir Ferramentas'}
  ];
  const norm=text=>' '+String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' ';
  function askTopic(question){
    const clean=norm(question);
    return topics.map(topic=>({topic,score:topic.terms.reduce((total,term)=>total+(clean.includes(norm(term))?(term.includes(' ')?3:1):0),0)}))
      .filter(item=>item.score>0).sort((a,b)=>b.score-a.score)[0]?.topic;
  }
  const styles=document.createElement('link');
  styles.rel='stylesheet';styles.href='/suporte.css';document.head.append(styles);
  const widget=document.createElement('aside');
  widget.className='support-widget';
  widget.innerHTML='<button type="button" class="support-launch" aria-expanded="false" aria-controls="supportChat">Suporte</button><section id="supportChat" class="support-chat" aria-labelledby="supportTitle" hidden><header class="support-header"><div><h2 id="supportTitle">Ajuda do Venda Estoque IA</h2><p>Assistente virtual</p></div><button type="button" class="support-close" aria-label="Fechar suporte">×</button></header><div class="support-messages" role="log" aria-live="polite"></div><div class="support-topics"></div><form class="support-form"><label><span>Pergunte sobre o app</span><input maxlength="250" placeholder="Ex.: como vender no caixa?" autocomplete="off" required></label><button>Enviar</button></form></section>';
  document.body.append(widget);
  const get=selector=>widget.querySelector(selector);
  const chat=get('#supportChat'),launch=get('.support-launch'),messages=get('.support-messages'),topicsEl=get('.support-topics'),input=get('input');
  function message(text,kind='answer',topic){
    const row=document.createElement('div');row.className='support-'+kind;row.textContent=text;
    if(topic?.link){
      const link=document.createElement('a');
      link.href=topic.url||(location.pathname==='/app'?'#'+topic.tab:'/app#'+topic.tab);
      link.textContent=topic.link;
      if(topic.tab&&typeof window.tab==='function'&&location.pathname==='/app'){
        link.onclick=event=>{event.preventDefault();window.tab(topic.tab);setOpen(false)};
      }
      row.append(document.createElement('br'),link);
    }
    messages.append(row);messages.scrollTop=messages.scrollHeight;
  }
  function choose(topic){
    message(topic.label,'question');message(topic.answer,'answer',topic);
  }
  function showTopics(items){
    topicsEl.replaceChildren(...items.map(topic=>{
      const button=document.createElement('button');button.type='button';button.textContent=topic.label;
      button.onclick=()=>choose(topic);return button;
    }));
  }
  function setOpen(open){
    chat.hidden=!open;launch.setAttribute('aria-expanded',String(open));
    if(open)input.focus();else launch.focus();
  }
  launch.onclick=()=>setOpen(chat.hidden);
  get('.support-close').onclick=()=>setOpen(false);
  widget.addEventListener('keydown',event=>{if(event.key==='Escape'&&!chat.hidden)setOpen(false)});
  get('form').onsubmit=event=>{
    event.preventDefault();const question=input.value.trim();if(!question)return;
    message(question,'question');input.value='';
    const topic=askTopic(question);
    if(topic)message(topic.answer,'answer',topic);
    else {
      message('Não encontrei essa dúvida no tutorial. Tente informar o nome da tela ou escolha um dos assuntos abaixo.');
      showTopics(topics);
    }
  };
  message('Olá! Posso ajudar com vendas, produtos, estoque, acessos e instalação.');
  showTopics([topics[0],topics[1],topics[2],topics[5]]);
})();
