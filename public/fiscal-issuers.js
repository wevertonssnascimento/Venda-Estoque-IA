export const fiscalUfs = Object.freeze('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));

const sebrae = Object.freeze({
  name: 'Emissor Sebrae',
  url: 'https://emissornfe.sebrae.com.br',
  guidance: 'Emita no portal do Sebrae após habilitar a NFC-e do seu estabelecimento.'
});

const parana = Object.freeze({
  name: 'WLG Sistemas',
  url: 'https://app.wlgsistemas.com.br',
  guidance: 'A WLG anuncia NFC-e gratuita. Antes de usar, confirme com a WLG a habilitação do modelo 65 no Paraná e faça o pedido de uso no Receita/PR.',
  source: 'https://sped.fazenda.pr.gov.br/NFCe/Pagina/Credenciamento-de-emissores'
});

const santaCatarina = Object.freeze({
  name: 'Nota Fiscal Fácil',
  url: 'https://www.sef.sc.gov.br/orientacoes/nff-nota-fiscal-facil-mei-microempreendedor-individual',
  guidance: 'Opção gratuita para MEI com inscrição estadual em SC. Para o varejo em geral, consulte as regras de PAF-NFC-e da SEF/SC.',
  source: 'https://www.sef.sc.gov.br/saiba-mais/nfc-e-nota-fiscal-de-consumidor-eletronica'
});

export function suggestedFiscalIssuer(uf) {
  if (!fiscalUfs.includes(uf)) return null;
  if (uf === 'PR') return parana;
  if (uf === 'SC') return santaCatarina;
  return sebrae;
}

export function configuredFiscalIssuer(fiscal) {
  const option = suggestedFiscalIssuer(fiscal?.uf);
  return option && option.name.toLowerCase() === fiscal?.issuer?.trim().toLowerCase() ? option : null;
}
