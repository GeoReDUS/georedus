import { parseSchema as parseSchemaCenso } from '../2010_2022/parseSchema'

export const SOURCE_LABEL = 'CENSO 2022 - AMOSTRA'

//
// Same spreadsheet contract as cem_censo_2022 (one row per variant, the main
// row has variable_id === indicator_id). Only the source label and the legend
// suffix change, so that sample layers are told apart from the universe
// layers that share the same menu node.
//
export function parseSchema(viewSpec, allViewSpecs, context) {
  const PARSED_SCHEMA = parseSchemaCenso(
    { ...viewSpec, year: '2022' },
    allViewSpecs,
    context,
  )

  if (!PARSED_SCHEMA) {
    return null
  }

  return {
    ...PARSED_SCHEMA,
    sourceLabel: SOURCE_LABEL,
    keywords: PARSED_SCHEMA.keywords.map((keyword) =>
      keyword === 'CENSO 2022' ? SOURCE_LABEL : keyword,
    ),
    labels: Object.fromEntries(
      Object.entries(PARSED_SCHEMA.labels).map(([variableId, label]) => [
        variableId,
        label.replace(/\(2022\)$/, '(2022, amostra)'),
      ]),
    ),
  }
}
