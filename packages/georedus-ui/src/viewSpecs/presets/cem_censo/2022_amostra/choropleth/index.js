import { resolve } from '@orioro/resolve'
import { CHOROPLETH_MODULE_ID } from '../../2022/choropleth/constants'
import { intrauf } from '../../2022/choropleth/intrauf'
import { intrabr } from '../../2022/choropleth/intrabr'
import {
  area_ponderacao_metadata,
  area_ponderacao_sources,
  area_ponderacao_layers,
} from './area_ponderacao'
import { buildings_sources, buildings_layers } from './buildings'
import { customGeoJson_sources, customGeoJson_layers } from './customGeoJson'

//
// Same stages as cem_censo_2022, but the intramunicipal one shows áreas de
// ponderação instead of setores, plus buildings painted with the AP value and
// the custom geometry upload. intrauf and intrabr read the municipal view
// (`${source_table_id}_agg_cd_mun`, summed from the APs by SQL) as they are.
//
const STAGES_BY_ZOOM_LEVEL = {
  intramun: {
    metadata: area_ponderacao_metadata,
    sources: (opts) => ({
      ...area_ponderacao_sources(opts),
      ...buildings_sources(opts),
      ...customGeoJson_sources(opts),
    }),
    layers: (opts) => ({
      ...area_ponderacao_layers(opts),
      ...buildings_layers(opts),
      ...customGeoJson_layers(opts),
    }),
  },
  intrauf,
  intrabr,
}

function _stageResolver(stageKey, opts) {
  return resolve.fn((context) => {
    const stage = STAGES_BY_ZOOM_LEVEL[context.app.zoomLevel]?.[stageKey]

    return typeof stage === 'function' ? stage(opts) : {}
  })
}

export function choropleth(opts) {
  return {
    moduleId: CHOROPLETH_MODULE_ID,
    metadata: _stageResolver('metadata', opts),
    sources: _stageResolver('sources', opts),
    layers: _stageResolver('layers', opts),
  }
}
