import { resolve } from '@orioro/resolve'
import { CHOROPLETH_MODULE_ID } from '../../2022/choropleth/constants'
import { intrauf } from '../../2022/choropleth/intrauf'
import { intrabr } from '../../2022/choropleth/intrabr'
import {
  area_ponderacao_metadata,
  area_ponderacao_sources,
  area_ponderacao_layers,
} from './area_ponderacao'

//
// Same stages as cem_censo_2022, but the intramunicipal one shows áreas de
// ponderação instead of setores. intrauf and intrabr read the municipal view
// (`${source_table_id}_agg_cd_mun`, summed from the APs by SQL) as they are.
//
const STAGES_BY_ZOOM_LEVEL = {
  intramun: {
    metadata: area_ponderacao_metadata,
    sources: area_ponderacao_sources,
    layers: area_ponderacao_layers,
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
