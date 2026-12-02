import { pick } from 'lodash'
import { interpolate } from '@orioro/util'
import { resolve, resolveAsync } from '@orioro/resolve'
import { loadFlowmapData, DEFAULT_CLUSTER_ZOOMS } from './data'

//
// flowmap_od: origin-destination flow map rendered with flowmap.gl
// (deck.gl, see GeoReDUS/FlowmapOverlay.jsx) instead of MapLibre layers.
//
// Locations are clustered by the IBGE hierarchy as the map zooms out
// (UF > região intermediária > região imediata > município). Flows between
// clusters are summed; flows inside a cluster count in its location totals.
//
// Spreadsheet fields:
//   flows_url      PostgREST URL returning CSV with columns o, d, v
//   locations_url  PostgREST URL returning JSON rows with id, nm_mun, lon, lat,
//                  cd_rgi, nm_rgi, cd_rgint, nm_rgint, cd_uf, sigla_uf
//   style          flowmap.gl options (see FLOWMAP_STYLE_KEYS) plus
//                  clusterZooms: { uf, rgint, rgi, municipio }
//
// By default only flows with both ends on screen are drawn
// (flowEndpointsInViewportMode: 'both'), so zooming into a region shows the
// flows among its visible locations; conf.data.pontas switches to 'any'.
//
const FLOWMAP_STYLE_KEYS = [
  'colorScheme',
  'darkMode',
  'fadeEnabled',
  'fadeAmount',
  'fadeOpacityEnabled',
  'locationsEnabled',
  'locationTotalsEnabled',
  'locationLabelsEnabled',
  'adaptiveScalesEnabled',
  'maxTopFlowsDisplayNum',
  'flowEndpointsInViewportMode',
  'flowLineThicknessScale',
  'flowLinesRenderingMode',
  'highlightColor',
  'clusteringEnabled',
]

const DEFAULT_FLOWMAP_STYLE = {
  colorScheme: 'Teal',
  darkMode: false,
  fadeEnabled: true,
  //
  // In light mode the fade lightens the smallest flows by up to
  // 2 * fadeAmount %: 50 turns them white
  //
  fadeAmount: 20,
  locationTotalsEnabled: true,
  adaptiveScalesEnabled: true,
  maxTopFlowsDisplayNum: 300,
  flowEndpointsInViewportMode: 'both',
  clusteringEnabled: true,
  highlightColor: 'orange',
}

const LEGEND_COLOR = '#2a7f8a'

function _confSchema() {
  return {
    data: {
      escopo: {
        label: 'Fluxos exibidos',
        type: 'select',
        clearable: false,
        defaultValue: 'todos',
        options: [
          { value: 'todos', label: 'Todos' },
          { value: 'municipio', label: 'Só do município selecionado' },
        ],
        //
        // Filtering happens in the deck.gl layer: avoid re-resolving
        // metadata (and refetching data) when it changes
        //
        notify: 'download',
      },
      sentido: {
        label: 'Sentido',
        type: 'select',
        clearable: false,
        defaultValue: 'ALL',
        options: [
          { value: 'ALL', label: 'Saindo e chegando' },
          { value: 'OUTGOING', label: 'Saindo' },
          { value: 'INCOMING', label: 'Chegando' },
        ],
        notify: 'download',
      },
      tamanho: {
        label: 'Tamanho das localidades',
        type: 'select',
        clearable: false,
        defaultValue: 'total',
        options: [
          { value: 'total', label: 'Chegadas + saídas (sem fluxos internos)' },
          { value: 'flowmap', label: 'Chegadas + saídas + fluxos internos' },
        ],
        notify: 'download',
      },
      pontas: {
        label: 'Fluxos considerados',
        type: 'select',
        clearable: false,
        defaultValue: 'both',
        options: [
          { value: 'both', label: 'Origem e destino na tela' },
          { value: 'any', label: 'Origem ou destino na tela' },
        ],
        notify: 'download',
      },
    },
  }
}

function _legends(label) {
  return [
    {
      type: 'CategoricalLegend',
      title: label,
      items: [
        {
          id: 'fluxo',
          label: 'Fluxo entre localidades (espessura: pessoas)',
          box: {
            style: {
              height: 0,
              width: 24,
              borderTopStyle: 'solid',
              borderTopWidth: '4px',
              borderColor: LEGEND_COLOR,
            },
          },
        },
        {
          id: 'localidade',
          label:
            'Localidade ou grupo (tamanho: ver "Tamanho das localidades")',
          box: {
            style: {
              width: 14,
              height: 14,
              borderRadius: '50%',
              backgroundColor: LEGEND_COLOR,
            },
          },
        },
      ],
    },
  ]
}

export function flowmap_od(
  { flows_url, locations_url, style = {}, ...viewSpec },
  allViewSpecs,
  context,
) {
  if (!flows_url || !locations_url) {
    throw new Error('flowmap_od: flows_url and locations_url are required')
  }

  const urlContext = { METADATA_API_ENDPOINT: context.METADATA_API_ENDPOINT }
  const flowsUrl = interpolate(flows_url, urlContext)
  const locationsUrl = interpolate(locations_url, urlContext)
  const clusterZooms = {
    ...DEFAULT_CLUSTER_ZOOMS,
    ...(style.clusterZooms || {}),
  }

  const flowmapStyle = {
    ...DEFAULT_FLOWMAP_STYLE,
    ...pick(style, FLOWMAP_STYLE_KEYS),
  }

  return {
    ...pick(viewSpec, [
      'id',
      'path',
      'label',
      'sourceLabel',
      'metodology',
      'shortDescription',
    ]),
    confSchema: _confSchema(),
    metadata: resolveAsync.fn(async () => {
      const { data, getClusterName, getSelectionCoordKeys, getIdsAtCoords } =
        await loadFlowmapData({
          flowsUrl,
          locationsUrl,
          clusterZooms,
        })

      //
      // Literal: the data holds hundreds of thousands of flows, which must
      // not be traversed by the expression resolver
      //
      return {
        flowmap: resolve.literal({
          data,
          getClusterName,
          getSelectionCoordKeys,
          getIdsAtCoords,
          style: flowmapStyle,
        }),
      }
    }),
    sources: {},
    layers: {},
    controls: {
      legends: _legends(viewSpec.label),
    },
  }
}
