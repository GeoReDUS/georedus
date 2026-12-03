import { resolve } from '@orioro/resolve'
import { dataJoin } from '@orioro/util'

import { downloadResolver } from '../../../util'

//
// Download of the selected variable for the APs of the municipio, with the
// base of the estimate (_src) flattened into columns. Geographic formats join
// the AP geometries from cem_malha_br_area_ponderacao_2022.
//
export function download(context, { PARSED_SCHEMA }) {
  const { METADATA_API_ENDPOINT } = context

  return downloadResolver({
    fileNameBase: [
      '$template',
      '${0}_${1}_georedus_censo_2022_amostra',
      [['$get', 'view.conf.data.variableId'], ['$get', 'municipioId']],
    ],

    mainVariableId: ['$get', 'view.conf.data.variableId'],
    availableVariableIds: [],

    fetchData: resolve.fn((ctx) => async ({ options }) => {
      const variableId = ctx.view.conf.data.variableId
      const source_table_id =
        PARSED_SCHEMA.variantsByVariableId[variableId].source_table_id

      const dataUrl =
        `${METADATA_API_ENDPOINT}/${source_table_id}?` +
        `cd_mun=eq.${ctx.app.municipioId}&` +
        `select=id,nm_ap,${variableId},${variableId}_src`

      const data = (await fetch(dataUrl).then((res) => res.json())).map(
        (entry) => {
          const newEntry = {
            ...entry,
            ...entry[`${variableId}_src`],
          }
          delete newEntry[`${variableId}_src`]
          return newEntry
        },
      )

      if (options.format === 'CSV') {
        return data
      }

      const geometriesUrl =
        `${METADATA_API_ENDPOINT}/cem_malha_br_area_ponderacao_2022?` +
        `cd_mun=eq.${ctx.app.municipioId}&` +
        `select=id,geom`

      const geometries = await fetch(geometriesUrl).then((res) => res.json())

      return dataJoin([geometries, data], {
        key: 'id',
      })
    }),
  })
}
