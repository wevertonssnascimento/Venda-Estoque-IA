# Venda Estoque IA

Aplicativo de estoque e vendas por empresa. Use `npm ci`, `npm test` e `npm run build`. Na Vercel, configure `DATABASE_URL` para um banco Neon exclusivo e aplique `schema.sql` antes da implantação.

A ativação do administrador exige `ESTOQUE_SETUP_HASH` (SHA-256 de um código aleatório de uso único) e `ESTOQUE_SETUP_EXPIRES` (data ISO 8601 futura). Abra `/admin.html#ativar` para definir a senha do proprietário. Depois da ativação, remova as duas variáveis. Crie o login dos clientes no painel administrativo.

Cada login representa uma empresa. O banco guarda estoque, SKUs já emitidos, movimentações, personalização e lançamentos de notas fiscais. Importe um backup JSON do app anterior em Ferramentas ao migrar de domínio ou conta. A primeira sessão no mesmo domínio também tenta carregar os dados locais da conta.

Em Vendas e compras, envie o XML da NF-e/NFC-e ou fotografe o DANFE. O reconhecimento da foto roda no navegador e pode deixar campos em branco ou interpretar valores incorretamente. Revise a chave, o fornecedor, a data, as quantidades, as unidades e os custos antes de confirmar. O histórico guarda os dados do lançamento e sua chave de acesso. O histórico permite baixar o XML enviado ou a cópia JPEG reduzida da foto. O backup JSON contém os lançamentos e os arquivos fiscais permanecem vinculados à conta.

No Android, instale pelo Chrome. No iPhone, use Safari, Compartilhar e Adicionar à Tela de Início. O estoque precisa de conexão.

No inventário, abra QR no produto e imprima ou baixe a etiqueta. Em Vendas e compras, toque em Ler QR do produto e aponte a câmera. Confira o item selecionado, informe o tipo e a quantidade e registre a movimentação. O tutorial e as perguntas frequentes estão em Ferramentas.

No painel de assinantes, gere um convite para o e-mail do cliente e copie o link. O cliente tem sete dias para definir a senha, e o cadastro muda de pendente para ativo após a confirmação. A referência do pedido é opcional. Para trocar um convite expirado, use Gerar novo convite.

A Visão geral filtra os indicadores e gráficos por mês, categoria e produto. Em Personalizar, salve o nome e a logo e copie o link de entrada da empresa para usar a identificação em outro aparelho.

Em Personalizar, selecione o perfil do comércio para receber sugestões de categorias e configurar o prazo de alerta de validade. Os produtos podem ter código de barras, local no estoque e controle por lote. A Visão geral reúne ações de reposição, validade e revisão de preços.

No painel administrativo, Criar acesso manual permite registrar e-mail e senha temporária. O cliente troca a senha no primeiro acesso antes de abrir o estoque.

Na aba Caixa, adicione produtos pelo nome, SKU ou código de barras e confirme a forma de pagamento depois de receber. O proprietário administra até quatro operadores de caixa ativos. Cada operador define uma senha definitiva no primeiro login e registra vendas com identificação própria. Os comprovantes são registros não fiscais. O tutorial, o fluxo de trabalho e as perguntas frequentes ficam em Ferramentas. Use a caixa Suporte para ajuda sobre as telas.
