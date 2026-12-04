//
// Number format by variable id (cn22 naming): proportions (_2, 0 to 1) as
// percent, income (block ams10) in reais, everything else (means, counts) with up to 1 decimal.
//
export function numberFormat(variableId = '') {
  if (/_2$/.test(variableId)) {
    return { style: 'percent', maximumFractionDigits: 1 }
  }

  if (variableId.startsWith('cn22_ams10_')) {
    return { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }
  }

  return { maximumFractionDigits: 1 }
}

export function formatValue(variableId, value) {
  return typeof value === 'number'
    ? value.toLocaleString('pt-BR', numberFormat(variableId))
    : value
}
