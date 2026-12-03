//
// Number format by variable id prefix: proportions (0 to 1) as percent,
// income in reais, everything else (means, counts) with up to 1 decimal.
//
export function numberFormat(variableId = '') {
  if (/^(pct_|taxa_)/.test(variableId)) {
    return { style: 'percent', maximumFractionDigits: 1 }
  }

  if (variableId.startsWith('renda_')) {
    return { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }
  }

  return { maximumFractionDigits: 1 }
}

export function formatValue(variableId, value) {
  return typeof value === 'number'
    ? value.toLocaleString('pt-BR', numberFormat(variableId))
    : value
}
