import { GeoReDUS } from '../../../GeoReDUS'

import { versionedSearchParamsStateHook } from '@orioro/react-versioned-state'
import { useSearchParams, BrowserRouter } from 'react-router-dom'

export default {
  title: 'Presets / flowmap_od',
  parameters: {
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <BrowserRouter>
        <Story />
      </BrowserRouter>
    ),
  ],
}

const API = {
  METADATA_API_ENDPOINT: (
    process.env.STORYBOOK_METADATA_API_ENDPOINT || ''
  ).replace(/\/$/, ''),
  VECTOR_TILE_SERVER_ENDPOINT: (
    process.env.STORYBOOK_VECTOR_TILE_SERVER_ENDPOINT || ''
  ).replace(/\/$/, ''),
  RASTER_TILE_SERVER_ENDPOINT: (
    process.env.STORYBOOK_RASTER_TILE_SERVER_ENDPOINT || ''
  ).replace(/\/$/, ''),
}

const VERSION_SPECS = [
  {
    id: 'v0',
    fromPrev: (prev) => ({ baseMapStyle: 'dataviz', ...(prev || {}) }),
    fromNext: (next) => next || {},
  },
]

const useVersionedSearchParamsState = versionedSearchParamsStateHook(
  VERSION_SPECS,
  useSearchParams,
)

const LOCATIONS_URL =
  '${METADATA_API_ENDPOINT}/cem_ponto_br_municipio_2022' +
  '?select=id,nm_mun,lon,lat,cd_rgi,nm_rgi,cd_rgint,nm_rgint,cd_uf,sigla_uf'

const flowsUrl = (motivo) =>
  '${METADATA_API_ENDPOINT}/cem_censo_2022_amostra_fluxo_mun_mun' +
  `?motivo=eq.${motivo}&select=o:cd_mun_orig,d:cd_mun_dest,v:cn22_ams11_des_flux_1`

const VIEW_SPECS = {
  all: [
    [
      {
        id: 'cem_censo_2022_amostra_flowmap_trabalho',
        collection_id: 'test',
        indicator_id: 'test',
        preset: 'flowmap_od',
        flows_url: flowsUrl('trabalho'),
        locations_url: LOCATIONS_URL,
        path: 'Flowmap Test / 2022 / Deslocamento',
        label: 'Fluxos de trabalho entre municípios',
        sourceLabel: 'IBGE, Censo 2022 (amostra)',
        shortDescription:
          'Pessoas que trabalham em outro município, agrupadas por UF e regiões do IBGE conforme o zoom.',
      },
      {
        id: 'cem_censo_2022_amostra_flowmap_estudo',
        collection_id: 'test',
        indicator_id: 'test',
        preset: 'flowmap_od',
        flows_url: flowsUrl('estudo'),
        locations_url: LOCATIONS_URL,
        path: 'Flowmap Test / 2022 / Deslocamento',
        label: 'Fluxos de estudo entre municípios',
        sourceLabel: 'IBGE, Censo 2022 (amostra)',
        style: { colorScheme: 'Purples' },
      },
    ],
  ],
}

export const Basic = () => {
  const [stateStorage, setStateStorage] = useVersionedSearchParamsState(
    {
      // São Paulo (IBGE id)
      municipioId: 3550308,
    },
    {
      schema: {
        baseMapStyle: 'string',
        municipioId: 'string',
        regional: 'boolean',
        viewConf: 'object',
        env: 'string',
      },
    },
  )

  return (
    <GeoReDUS
      state={stateStorage}
      onSetState={setStateStorage}
      viewSpecs={VIEW_SPECS}
      api={API}
    />
  )
}
