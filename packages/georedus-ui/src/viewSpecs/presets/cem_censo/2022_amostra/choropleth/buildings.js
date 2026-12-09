import { resolve } from '@orioro/resolve'
import { get } from '@orioro/get'
import {
  buildings_layers,
  BUILDINGS_MIN_ZOOM,
} from '../../2022/choropleth/intramun/buildings'

//
// Buildings painted with the value of the área de ponderação (AP) of their
// setor. The building tiles carry setor_2022_id; the RPC
// cem_censo_2022_amostra_data_tile maps each setor of the tile to its AP
// (ibge.censo_2022_composicao_ap) and returns the AP value keyed by setor.
//
const BUILDINGS_SOURCE_ID = 'overture_br_buildings.geom'

export function buildings_sources({ GLOBAL_CONTEXT, PARSED_SCHEMA }) {
  const { VECTOR_TILE_SERVER_ENDPOINT, METADATA_API_ENDPOINT } = GLOBAL_CONTEXT

  return {
    [BUILDINGS_SOURCE_ID]: {
      type: 'vector',
      attribution: PARSED_SCHEMA.sourceLabel,
      minzoom: BUILDINGS_MIN_ZOOM,
      maxzoom: BUILDINGS_MIN_ZOOM,
      tiles: [
        resolve.fn((context) => {
          const variableId = get(context, 'view.conf.data.variableId')
          const variant = PARSED_SCHEMA.variantsByVariableId[variableId]

          return [
            '$vtxUrl',
            {
              tiles: `${VECTOR_TILE_SERVER_ENDPOINT}/${BUILDINGS_SOURCE_ID}/{z}/{x}/{y}`,
              data: [
                [
                  'setor_2022_id:id',
                  `${METADATA_API_ENDPOINT}/rpc/cem_censo_2022_amostra_data_tile?` +
                    `table_id=${variant.source_table_id}&` +
                    `variable_id=${variableId}&` +
                    `z={z}&x={x}&y={y}`,
                ],
              ],
            },
          ]
        }),
      ],
    },
  }
}

//
// Same layers as cem_censo_2022 (non-residential buildings left grey in
// "População e domicílios"; hidden when a custom geometry is loaded)
//
export { buildings_layers, BUILDINGS_MIN_ZOOM }
