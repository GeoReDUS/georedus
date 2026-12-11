import { GeoReDUS } from '../../../GeoReDUS'

import { versionedSearchParamsStateHook } from '@orioro/react-versioned-state'
import { useSearchParams, BrowserRouter } from 'react-router-dom'

export default {
  title: 'Presets / vector_point_continuous',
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

const VIEW_SPECS = {
  all: [
    [
      {
        id: 'suas_malha_cras_2025.linear',
        collection_id: 'test',
        indicator_id: 'test',
        preset: 'vector_point_continuous',
        tiles: '${VECTOR_TILE_SERVER_ENDPOINT}/suas_malha_cras_2025/{z}/{x}/{y}',
        source_layer: 'suas_malha_cras_2025',
        path: 'Point Continuous Test / _ ',
        label: 'CRAS - linear',
        measure_unit: 'famílias',
        style: {
          color: 'schemeGeoReDUS.roxo',
          radius: {
            valueKey: 'capacidade_ref',
            values:
              '${METADATA_API_ENDPOINT}/suas_malha_cras_2025?select=value:capacidade_ref',
          },
        },
        tooltip: {
          title: 'nome',
          entries: ['capacidade_ref'],
        },
        sourceLabel: 'Test',
        shortDescription: 'Vector Point Continuous Preset',
      },
      {
        id: 'suas_malha_cras_2025.natural_breaks',
        collection_id: 'test',
        indicator_id: 'test',
        preset: 'vector_point_continuous',
        tiles: '${VECTOR_TILE_SERVER_ENDPOINT}/suas_malha_cras_2025/{z}/{x}/{y}',
        source_layer: 'suas_malha_cras_2025',
        path: 'Point Continuous Test / _ ',
        label: 'CRAS - quebras naturais',
        measure_unit: 'famílias',
        style: {
          color: 'schemeGeoReDUS.roxo',
          radius: {
            valueKey: 'capacidade_ref',
            values:
              '${METADATA_API_ENDPOINT}/suas_malha_cras_2025?select=value:capacidade_ref',
            classificationMethod: { type: 'naturalBreaks', k: 5 },
          },
        },
        tooltip: {
          title: 'nome',
          entries: ['capacidade_ref'],
        },
        sourceLabel: 'Test',
        shortDescription: 'Vector Point Continuous Preset',
      },
      {
        id: 'suas_malha_cras_2025.quantile',
        collection_id: 'test',
        indicator_id: 'test',
        preset: 'vector_point_continuous',
        tiles: '${VECTOR_TILE_SERVER_ENDPOINT}/suas_malha_cras_2025/{z}/{x}/{y}',
        source_layer: 'suas_malha_cras_2025',
        path: 'Point Continuous Test / _ ',
        label: 'CRAS - quantis',
        measure_unit: 'famílias',
        style: {
          color: 'schemeGeoReDUS.roxo',
          radius: {
            valueKey: 'capacidade_ref',
            values:
              '${METADATA_API_ENDPOINT}/suas_malha_cras_2025?select=value:capacidade_ref',
            classificationMethod: 'quantile',
          },
        },
        tooltip: {
          title: 'nome',
          entries: ['capacidade_ref'],
        },
        sourceLabel: 'Test',
        shortDescription: 'Vector Point Continuous Preset',
      },
      {
        id: 'suas_malha_cras_2025.custom',
        collection_id: 'test',
        indicator_id: 'test',
        preset: 'vector_point_continuous',
        tiles: '${VECTOR_TILE_SERVER_ENDPOINT}/suas_malha_cras_2025/{z}/{x}/{y}',
        source_layer: 'suas_malha_cras_2025',
        path: 'Point Continuous Test / _ ',
        label: 'CRAS - personalizado',
        measure_unit: 'famílias',
        style: {
          color: 'schemeGeoReDUS.roxo',
          radius: {
            valueKey: 'capacidade_ref',
            values:
              '${METADATA_API_ENDPOINT}/suas_malha_cras_2025?select=value:capacidade_ref',
            classificationMethod: { type: 'custom', breaks: [500, 1000, 2500] },
          },
        },
        tooltip: {
          title: 'nome',
          entries: ['capacidade_ref'],
        },
        sourceLabel: 'Test',
        shortDescription: 'Vector Point Continuous Preset',
      },
    ],
  ],
}

export const Basic = () => {
  const [stateStorage, setStateStorage] = useVersionedSearchParamsState(
    {
      // Maceió (IGBE id)
      municipioId: 2704302,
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
      // leftPanel={{
      //   categoryIcons: CATEGORY_ICONS,
      // }}
    />
  )
}
