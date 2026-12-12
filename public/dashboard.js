function dashboardData(state,{month,category,product}) {
  const products=state.products.filter(p=>(!category || (p.category||'')===category) && (!product || p.id===product));
  const ids=new Set(products.map(p=>p.id));
  const moves=state.moves.filter(m=>m.date.startsWith(month) && ((!category && !product) || ids.has(m.id)));
  const sales=moves.filter(m=>m.type==='sale');
  const gross=sales.reduce((total,m)=>total+(m.lineTotal??m.qty*m.price),0);
  const fees=sales.reduce((total,m)=>total+m.fee,0);
  const cost=sales.reduce((total,m)=>total+m.qty*m.cost,0);
  const loss=moves.filter(m=>m.type==='loss').reduce((total,m)=>total+m.qty*m.cost,0);
  const grouped=new Map();
  for(const m of moves) {
    const day=grouped.get(m.date) || {gross:0,sale:0,purchase:0,loss:0};
    day[m.type]++;
    if(m.type==='sale') day.gross+=(m.lineTotal??m.qty*m.price);
    grouped.set(m.date,day);
  }
  const [year,monthNumber]=month.split('-').map(Number);
  const days=new Date(year,monthNumber,0).getDate();
  const daily=Array.from({length:days},(_,i)=>grouped.get(month+'-'+String(i+1).padStart(2,'0')) || {gross:0,sale:0,purchase:0,loss:0});
  const ranking=new Map();
  for (const m of sales) {
    const item=ranking.get(m.id)||{name:m.name,qty:0,unit:m.unit,gross:0};
    item.qty+=m.qty;
    item.gross+=(m.lineTotal??m.qty*m.price);
    ranking.set(m.id,item);
  }
  return {products,moves,sales,gross,fees,result:gross-fees-cost-loss,daily,
    value:products.reduce((total,p)=>total+p.qty*p.cost,0),
    low:products.filter(p=>p.qty<=p.min),
    moved:new Set(moves.filter(m=>ids.has(m.id)).map(m=>m.id)).size,
    sold:new Set(sales.filter(m=>ids.has(m.id)).map(m=>m.id)).size,
    ranked:[...ranking.values()].sort((a,b)=>b.gross-a.gross).slice(0,6)};
}
function renderDashboard(state) {
  const get=id=>document.getElementById(id);
  const category=get('dashCategory'), product=get('dashProduct');
  const previousCategory=category.value, previousProduct=product.value;
  const categories=[...new Set(state.products.map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  category.replaceChildren(new Option('Todas as categorias',''),...categories.map(name=>new Option(name,name)));
  if(categories.includes(previousCategory)) category.value=previousCategory;
  const options=state.products.filter(p=>!category.value||p.category===category.value);
  product.replaceChildren(new Option('Todos os produtos',''),...options.map(p=>new Option(p.name+' · '+p.sku,p.id)));
  if(options.some(p=>p.id===previousProduct)) product.value=previousProduct;
  const month=get('month').value||today().slice(0,7);
  const data=dashboardData(state,{month,category:category.value,product:product.value});
  const {gross,fees,result,value,low,sales,daily,moves,products,moved,sold,ranked}=data;
  const [year,monthNumber]=month.split('-').map(Number);
  const period=new Date(year,monthNumber-1,1).toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
  get('dashPeriod').textContent=period+' · '+moves.length+' '+(moves.length===1?'movimentação':'movimentações');
  get('metrics').innerHTML=[
    ['Faturamento',money(gross)],['Resultado estimado',money(result)],['Estoque a custo',money(value)],
    ['Vendas registradas',sales.length],['Ticket médio',money(sales.length?gross/sales.length:0)],['Itens para repor',low.length]
  ].map(([title,value])=>'<div class="metric"><span>'+title+'</span><strong>'+value+'</strong></div>').join('');
  const maxDaily=Math.max(...daily.map(day=>day.gross),1);
  get('dashChart').hidden=!sales.length;
  get('dashNoSales').hidden=Boolean(sales.length);
  get('dashChart').replaceChildren(...daily.map((day,i)=>{
    const item=document.createElement('div');
    item.className='dash-day';
    item.title='Dia '+(i+1)+' · '+money(day.gross);
    const fill=document.createElement('span');
    fill.style.height=(day.gross/maxDaily*100)+'%';
    item.append(fill);
    return item;
  }));
  get('dashDailyList').hidden=!sales.length;
  get('dashDailyTable').innerHTML=daily.map((day,i)=>day.sale?'<tr><td>'+String(i+1).padStart(2,'0')+'/'+String(monthNumber).padStart(2,'0')+'</td><td>'+day.sale+'</td><td>'+money(day.gross)+'</td></tr>':'').join('');
  get('dashFunnel').innerHTML=[['Produtos no catálogo',products.length],['Com movimentação',moved],['Com venda',sold]]
    .map(([label,count])=>'<div class="dash-stage"><span>'+label+'</span><strong>'+count+'</strong><div class="dash-track"><span style="width:'+(products.length?count/products.length*100:0)+'%"></span></div></div>').join('');
  const count=type=>moves.filter(m=>m.type===type).length;
  get('dashMoves').innerHTML=[['Vendas','sale'],['Entradas','purchase'],['Perdas','loss']].map(([label,type])=>'<li>'+label+' <strong>'+count(type)+'</strong></li>').join('');
  get('ranking').innerHTML=ranked.map(item=>'<div class="dash-ranked"><div><strong>'+esc(item.name)+'</strong><span>'+showQty(item.qty,item.unit)+' · '+money(item.gross)+'</span></div><div class="dash-track"><span style="width:'+(ranked[0].gross?item.gross/ranked[0].gross*100:0)+'%"></span></div></div>').join('')||'<p class="dash-empty">Nenhuma venda com os filtros atuais.</p>';
  get('insights').innerHTML=low.map(p=>'<p class="warn">'+esc(p.name)+' · '+showQty(p.qty,p.unit)+' disponíveis</p>').join('')+
    (low.length?'':'<p>Nenhum produto abaixo do mínimo.</p>')+
    '<p>Margem estimada '+(gross?(result/gross*100).toFixed(1):'0')+'% · Taxas de vendas '+money(fees)+'</p>';
}
