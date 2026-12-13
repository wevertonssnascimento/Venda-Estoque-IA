function movementOrigins(state){
  const sales=new Map((state.tillSales||[]).map(sale=>[sale.id,sale]));
  return state.moves.map(move=>{
    const sale=sales.get(move.tillSaleId);
    if(sale)return {move,key:'operator:'+sale.actorId,label:sale.operator||'Caixa não identificado'};
    return move.tillSaleId?{move,key:'unknown',label:'Caixa não identificado'}:{move,key:'outside',label:'Fora do Caixa'};
  });
}
function movementValueInCents(move){
  const value=move.lineTotal??move.qty*move.price;
  return Math.round((value+Number.EPSILON*Math.max(1,Math.abs(value)))*100);
}
function renderMovementHistory(state){
  const filter=document.getElementById('historyOperator');
  const previous=filter.value;
  const rows=movementOrigins(state);
  const choices=new Map(rows.map(row=>[row.key,row.label]));
  filter.replaceChildren(new Option('Todas as origens',''),...[...choices].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')).map(([key,label])=>new Option(label,key)));
  if(choices.has(previous))filter.value=previous;
  const shown=rows.filter(row=>!filter.value||row.key===filter.value).reverse();
  const columns=['Data','Tipo','Produto','Qtd.','Caixa / operador','Fornecedor','Lotes','Valor unit.','Taxas','Valor total'];
  const table='<table><thead><tr>'+columns.map(name=>'<th scope="col">'+name+'</th>').join('')+'</tr></thead><tbody>';
  let totalCents=0;
  const body=shown.map(({move:m,label})=>{
    const cents=movementValueInCents(m);
    totalCents+=cents;
    const values=[m.date,{sale:'Venda',purchase:'Compra',loss:'Perda'}[m.type],m.name,showQty(m.qty,m.unit),
      label,m.supplier||'—',(m.lotAllocations||[]).map(lot=>lot.code).join(', ')||'—',money(m.price),money(m.fee),money(cents/100)];
    return '<tr>'+values.map(value=>'<td>'+esc(value)+'</td>').join('')+'</tr>';
  }).join('');
  const empty='<tr><td colspan="'+columns.length+'">Nenhuma movimentação para esta origem.</td></tr>';
  const footer='<tfoot><tr><th colspan="'+(columns.length-1)+'" scope="row">Total das movimentações exibidas</th><td><strong>'+esc(money(totalCents/100))+'</strong></td></tr></tfoot>';
  document.getElementById('history').innerHTML=table+(body||empty)+'</tbody>'+footer+'</table>';
}

