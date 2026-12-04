import { fileReadAs } from '@orioro/react-ui-core'
import { resolve } from '@orioro/resolve'
import { get } from '@orioro/get'
import { Z_OVERLAY_BASE_1000 } from '../../../../zIndexes'
import { _censoColorScheme } from '../../2022/choropleth/intramun/metadata/util'
// Same "Sem dados" color as the AP layer
const NO_DATA_COLOR = '#d9d9d9'
import { customGeoJson_sources } from '../../2022/choropleth/intramun/customGeoJson'
import { numberFormat, formatValue } from '../format'

export { customGeoJson_sources }

//
// Custom geometry (user upload) for cem_censo_2022_amostra. Values come from
// the RPC cem_censo_2022_amostra_aggregate_by_geojson: mean of the AP values
// weighted by the area of intersection with each polygon (suppressed APs left
// out). Medians cannot be averaged: the upload is inactive for them.
//
const AREA_FEATURE_TYPES = ['Polygon', 'MultiPolygon']

export function isMedianVariable(variableId = '') {
  return variableId.includes('mediana')
}

//
// Natural breaks fail (ckmeans) when there are fewer distinct values than
// classes, which is common with a handful of uploaded polygons: the number of
// classes is capped by the distinct values, and below 3 the steps are built
// by hand with the 3-class scheme.
//
function _colorScaleStops(scaleValues, colorScheme) {
  const distinct = [...new Set(scaleValues)].sort((a, b) => a - b)

  if (distinct.length === 0) {
    return null
  }

  if (distinct.length < 3) {
    const scale = colorScheme.scalesByK[3]

    return [
      NO_DATA_COLOR,
      ...distinct.flatMap((value, index) => [value, scale[index + 1]]),
    ]
  }

  return [
    '$naturalBreaks',
    scaleValues,
    {
      ...colorScheme,
      minK: Math.min(5, distinct.length),
      maxK: Math.min(9, distinct.length),
      defaultColor: NO_DATA_COLOR,
    },
  ]
}

export async function customGeoJSON_metadata(opts, context) {
  const { GLOBAL_CONTEXT, PARSED_SCHEMA } = opts

  try {
    const GEO_JSON_BASE = JSON.parse(
      await fileReadAs(
        context.view.conf.data.customSpatialAggregationUnit,
        'text',
      ),
    )

    const AREAS_FEATURES = GEO_JSON_BASE.features.filter((feat) =>
      AREA_FEATURE_TYPES.includes(feat.geometry?.type),
    )

    const AREAS_GEOJSON = { ...GEO_JSON_BASE, features: AREAS_FEATURES }

    const variableId = context.view.conf.data.variableId
    const variant = PARSED_SCHEMA.variantsByVariableId[variableId]
    const colorScheme = _censoColorScheme(variant.colorScheme)

    const variableValues = isMedianVariable(variableId)
      ? AREAS_FEATURES.map(() => null)
      : (
          await fetch(
            `${GLOBAL_CONTEXT.METADATA_API_ENDPOINT}/rpc/cem_censo_2022_amostra_aggregate_by_geojson`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                geometries: AREAS_FEATURES.map((feat) => feat.geometry),
                table_id: variant.source_table_id,
                variable_id: variableId,
              }),
            },
          ).then((res) => res.json())
        ).map((value) => (value === null ? null : Number(value)))

    const scaleValues = variableValues.filter((v) => typeof v === 'number')

    return {
      labels: PARSED_SCHEMA.labels,
      measureUnits: PARSED_SCHEMA.measureUnits,
      customGeoJSON: { AREAS_FEATURES, AREAS_GEOJSON },
      variableValues,
      colorScaleStops: _colorScaleStops(scaleValues, colorScheme),
    }
  } catch (err) {
    console.error(err)

    return {}
  }
}

function _legends() {
  return [
    {
      type: 'SequentialColorLegend',
      title: [
        '$get',
        ['$get', 'view.conf.data.variableId'],
        ['$get', 'view.metadata.labels'],
      ],
      unit: [
        '$get',
        ['$get', 'view.conf.data.variableId'],
        ['$get', 'view.metadata.measureUnits'],
      ],
      steps: [
        '$coalesce',
        ['$get', 'view.metadata.colorScaleStops'],
        ['transparent', 0, NO_DATA_COLOR, 1],
      ],
      format: {
        number: resolve.fn((context) => [
          'pt-BR',
          numberFormat(get(context, 'view.conf.data.variableId')),
        ]),
        below: 'Sem dados',
        above: [
          '$if',
          ['$empty', ['$get', 'view.metadata.colorScaleStops']],
          null,
          'Acima de ${0}',
        ],
      },
      __filterFeaturesForStep: (stepInfo, features) =>
        features.filter((feature) => {
          const value = feature.properties?.value

          return (
            typeof value === 'number' &&
            value >= stepInfo.min &&
            (value <= stepInfo.max || stepInfo.max === null)
          )
        }),
    },
  ]
}

export function customGeoJson_layers({ PARSED_SCHEMA }) {
  const hidden = [
    '$empty',
    ['$get', 'view.conf.data.customSpatialAggregationUnit'],
  ]

  return {
    customGeoJSON_Areas_fill: {
      zIndex: Z_OVERLAY_BASE_1000,
      hidden,
      source: 'customGeoJSON_Areas',
      type: 'fill',
      legends: _legends(),
      tooltip: {
        title: [
          '$literal',
          [
            '$coalesce',
            ['$get', 'feature.properties.name'],
            ['$get', 'feature.properties.nome'],
            ['$get', 'feature.properties.label'],
            ['$get', 'feature.properties.title'],
            ['$get', 'feature.properties.id'],
            'Área',
          ],
        ],
        entries: [
          '$literal',
          resolve.fn((context) => {
            const variableId = get(context, 'view.conf.data.variableId')
            const variableLabel = get(
              context,
              `view.metadata.labels.${variableId}`,
            )
            const value = get(context, 'feature.properties.value')

            if (isMedianVariable(variableId)) {
              return [
                [variableLabel, 'Indisponível'],
                ['Medianas não podem ser recalculadas para outra malha', ' '],
              ]
            }

            if (typeof value !== 'number') {
              return [
                [variableLabel, 'Sem dados'],
                ['Sem área de ponderação com dado na área', ' '],
              ]
            }

            return [
              [variableLabel, formatValue(variableId, value)],
              [
                'Média das áreas de ponderação, ponderada pela área de interseção',
                ' ',
              ],
            ]
          }),
        ],
      },
      paint: {
        'fill-color': resolve.fn(({ view }) =>
          view.metadata.colorScaleStops
            ? [
                'step',
                ['coalesce', ['get', 'value'], -1],
                ...view.metadata.colorScaleStops,
              ]
            : NO_DATA_COLOR,
        ),
        'fill-opacity': ['$get', 'view.conf.style.layerOpacity'],
        'fill-outline-color': 'transparent',
      },
    },
    customGeoJSON_Areas_line: {
      zIndex: Z_OVERLAY_BASE_1000 + 1,
      hidden,
      source: 'customGeoJSON_Areas',
      type: 'line',
      paint: {
        'line-color': resolve.fn((context) => {
          const variableId = context.view.conf.data.variableId
          const variant = PARSED_SCHEMA.variantsByVariableId[variableId]

          return _censoColorScheme(variant.colorScheme).scalesByK[5][4]
        }),
        'line-width': 2,
      },
    },
  }
}
