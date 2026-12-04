import { resolve, resolveAsync } from '@orioro/resolve'
import { get } from '@orioro/get'
import { $urlSearch } from '../../../../resolveView/customExpr'
import { vtx } from '../../../../../vtxProtocol'
import { Z_OVERLAY_BASE_1000 } from '../../../../zIndexes'
import { _censoColorScheme } from '../../2022/choropleth/intramun/metadata/util'
import { INSUFFICIENT_DATA_COLOR } from '../../2022/choropleth/constants'
import { BUILDINGS_MIN_ZOOM } from './buildings'
import { customGeoJSON_metadata } from './customGeoJson'
import { numberFormat, formatValue } from '../format'

//
// Intramunicipal stage of cem_censo_2022_amostra: áreas de ponderação (AP).
//
// Geometry comes from the published AP tiles; values are joined by id from
// the theme view in public_read_api (`${source_table_id}`), which carries
// {variable} and {variable}_src. Suppressed APs (sigilo) come with NULL and
// are painted with the "Sem dados" color.
//
const AREA_PONDERACAO_SOURCE_ID = 'cem_malha_br_area_ponderacao_2022.geom'

//
// Colors for values below the first break: suppressed cells (NULL -> -1)
//
const NO_DATA_COLOR = '#d9d9d9'

function _parseSrc(src) {
  if (typeof src === 'string') {
    try {
      return JSON.parse(src)
    } catch (err) {
      return null
    }
  }

  return src && typeof src === 'object' ? src : null
}

export function area_ponderacao_metadata(opts) {
  const { GLOBAL_CONTEXT, PARSED_SCHEMA } = opts
  const { METADATA_API_ENDPOINT } = GLOBAL_CONTEXT

  return resolveAsync.fn(async (context) => {
    if (context.view?.conf?.data?.customSpatialAggregationUnit) {
      return await customGeoJSON_metadata(opts, context)
    }

    const municipioId = context.app.municipioId
    const ufId = municipioId.slice(0, 2)

    const variableId = get(context, 'view.conf.data.variableId')
    const variant = PARSED_SCHEMA.variantsByVariableId[variableId]

    //
    // Data for the whole UF: 2,993 municipios have a single AP, so the scale
    // is built from the APs of the UF. The same URL feeds the tile data join
    // (shared, so vtx caches it).
    //
    const rawDataCacheUrl = `${METADATA_API_ENDPOINT}/${variant.source_table_id}?${$urlSearch(
      [
        {
          select: ['id', 'cd_mun', variableId, `${variableId}_src`].join(','),
          cd_uf: `eq.${ufId}`,
        },
      ],
    )}`

    const rawData = await vtx.memoFetchData(rawDataCacheUrl)

    const scaleValues = rawData
      .map((entry) => entry[variableId])
      .filter((value) => typeof value === 'number')

    const colorScheme = _censoColorScheme(variant.colorScheme)

    return {
      labels: PARSED_SCHEMA.labels,
      measureUnits: PARSED_SCHEMA.measureUnits,
      rawDataCacheUrl,
      rawData,
      variableValues: scaleValues,
      colorScheme,
      colorScaleStops: scaleValues.length
        ? [
            '$naturalBreaks',
            scaleValues,
            {
              ...colorScheme,
              minK: 5,
              defaultColor: NO_DATA_COLOR,
            },
          ]
        : null,
    }
  })
}

export function area_ponderacao_sources({ GLOBAL_CONTEXT, PARSED_SCHEMA }) {
  const { VECTOR_TILE_SERVER_ENDPOINT } = GLOBAL_CONTEXT

  return {
    [AREA_PONDERACAO_SOURCE_ID]: {
      type: 'vector',
      attribution: PARSED_SCHEMA.sourceLabel,
      minzoom: 8,
      //
      // Overzoom above the buildings zoom, as the setor source of cem_censo_2022
      //
      maxzoom: BUILDINGS_MIN_ZOOM,
      promoteId: 'id',
      tiles: [
        [
          '$vtxUrl',
          {
            tiles: `${VECTOR_TILE_SERVER_ENDPOINT}/${AREA_PONDERACAO_SOURCE_ID}/{z}/{x}/{y}`,
            data: [['id', ['$get', 'view.metadata.rawDataCacheUrl']]],
          },
        ],
      ],
    },
  }
}

function _legends({ PARSED_SCHEMA }) {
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
        [
          'transparent',
          ['$min', ['$get', 'view.metadata.variableValues']],
          INSUFFICIENT_DATA_COLOR,
          ['$max', ['$get', 'view.metadata.variableValues']],
        ],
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

      //
      // Used @ GeoReDUS/GeoReDUS.jsx to highlight the features of a step
      //
      __filterFeaturesForStep: (stepInfo, features) => {
        return features.filter((feature) => {
          //
          // Only the selected variant is joined to the tiles
          //
          const value = PARSED_SCHEMA.variants
            .map((variant) => feature.properties?.[variant.variable_id])
            .find((v) => typeof v === 'number')

          return (
            typeof value === 'number' &&
            value >= stepInfo.min &&
            (value <= stepInfo.max || stepInfo.max === null)
          )
        })
      },
    },
  ]
}

function _tooltip() {
  return {
    title: [
      '$literal',
      [
        '$template',
        'Área de ponderação ${0}',
        [
          '$coalesce',
          ['$get', 'feature.properties.nm_ap'],
          ['$get', 'feature.properties.id'],
        ],
      ],
    ],
    entries: [
      '$literal',
      resolve.fn((context) => {
        const variableId = get(context, 'view.conf.data.variableId')
        const variableLabel = get(context, `view.metadata.labels.${variableId}`)
        const value = get(context, `feature.properties.${variableId}`)
        const src = _parseSrc(get(context, `feature.properties.${variableId}_src`))

        if (typeof value !== 'number') {
          return [
            [variableLabel, 'Sem dados'],
            ['Estimativa suprimida pelo sigilo do IBGE ou sem informação', ' '],
          ]
        }

        return [
          [variableLabel, formatValue(variableId, value)],
          ...(src
            ? [
                ['Base da estimativa', ' '],
                ...Object.entries(src).map(([key, srcValue]) => [
                  `- ${key}`,
                  typeof srcValue === 'number'
                    ? srcValue.toLocaleString('pt-BR')
                    : srcValue,
                ]),
              ]
            : []),
        ]
      }),
    ],
  }
}

export function area_ponderacao_layers(opts) {
  const { PARSED_SCHEMA } = opts

  //
  // NULL (sigilo) -> -1, below the first break: "Sem dados" color
  //
  const _fillColor = [
    '$flat',
    [
      [
        'step',
        ['coalesce', ['get', ['$get', 'view.conf.data.variableId']], -1],
      ],
      ['$get', 'view.metadata.colorScaleStops'],
    ],
  ]

  //
  // Without "dados regionais", only the APs of the selected municipio
  //
  const _filter = resolve.fn(({ app }) =>
    app.regional
      ? ['==', ['slice', ['get', 'cd_mun'], 0, 2], app.municipioId.slice(0, 2)]
      : ['==', ['get', 'cd_mun'], app.municipioId],
  )

  return {
    [`${AREA_PONDERACAO_SOURCE_ID}_fill`]: {
      hidden: [
        '$not',
        ['$empty', ['$get', 'view.metadata.customGeoJSON.AREAS_GEOJSON']],
      ],
      interactive: true,
      source: AREA_PONDERACAO_SOURCE_ID,
      'source-layer': AREA_PONDERACAO_SOURCE_ID,
      type: 'fill',
      legends: _legends(opts),
      tooltip: _tooltip(opts),
      filter: _filter,
      paint: {
        'fill-color': _fillColor,
        //
        // Low opacity from the buildings zoom on, so that buildings show up
        //
        'fill-opacity': [
          'step',
          ['zoom'],
          [
            'case',
            ['boolean', ['feature-state', 'hover'], false],
            1,
            ['$get', 'view.conf.style.layerOpacity'],
          ],
          BUILDINGS_MIN_ZOOM,
          ['case', ['boolean', ['feature-state', 'hover'], false], 0.2, 0.1],
        ],
        'fill-outline-color': 'transparent',
      },
    },

    [`${AREA_PONDERACAO_SOURCE_ID}_bounds`]: {
      zIndex: Z_OVERLAY_BASE_1000,
      hidden: [
        '$not',
        ['$empty', ['$get', 'view.metadata.customGeoJSON.AREAS_GEOJSON']],
      ],
      interactive: true,
      type: 'line',
      source: AREA_PONDERACAO_SOURCE_ID,
      'source-layer': AREA_PONDERACAO_SOURCE_ID,
      filter: _filter,
      paint: {
        'line-color': resolve.fn((context) => {
          const variableId = get(context, 'view.conf.data.variableId')
          const variant = PARSED_SCHEMA.variantsByVariableId[variableId]

          return _censoColorScheme(variant.colorScheme).scalesByK[3][2]
        }),
        //
        // As in the setor layer of cem_censo_2022: border only on hover
        //
        'line-width': [
          'step',
          ['zoom'],
          ['case', ['boolean', ['feature-state', 'hover'], false], 2, 0],
          BUILDINGS_MIN_ZOOM,
          ['case', ['boolean', ['feature-state', 'hover'], false], 4, 0],
        ],
        'line-opacity': [
          'case',
          ['boolean', ['feature-state', 'hover'], false],
          1,
          ['$get', 'view.conf.style.layerOpacity'],
        ],
      },
    },
  }
}
