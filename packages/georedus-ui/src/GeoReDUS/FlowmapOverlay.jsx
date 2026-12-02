import React, { useLayoutEffect, useMemo, useReducer, useState } from 'react'
import { useControl } from 'react-map-gl/maplibre'
import { MapLibreOverlay } from '@deck.gl/maplibre'
import { FlowmapLayer } from '@flowmap.gl/layers'
import { HoverTooltip } from '@orioro/react-maplibre-util'

const NUMBER_FORMAT = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 0,
})

const fmt = (value) => NUMBER_FORMAT.format(value || 0)

//
// deck.gl overlay sharing the MapLibre WebGL context (interleaved), so the
// flow map is drawn together with the base map and shows up in image exports.
//
function DeckOverlay({ layers }) {
  const overlay = useControl(
    () => new MapLibreOverlay({ interleaved: true, layers: [] }),
  )

  overlay.setProps({ layers })

  return null
}

function _tooltipSections(info) {
  const object = info?.object

  if (!object) {
    return null
  }

  if (object.type === 'location') {
    const { incomingCount, outgoingCount, internalCount } = object.totals || {}

    return [
      {
        title: object.name,
        entries: [
          ['Saindo', fmt(outgoingCount)],
          ['Chegando', fmt(incomingCount)],
          ...(internalCount ? [['Internos ao grupo', fmt(internalCount)]] : []),
        ],
      },
    ]
  }

  if (object.type === 'flow') {
    const originName = object.origin?.name || object.origin?.id
    const destName = object.dest?.name || object.dest?.id

    return [
      {
        title: `${originName} → ${destName}`,
        entries: [['Pessoas', fmt(object.count)]],
      },
    ]
  }

  return null
}

//
// Renders the views resolved by the `flowmap_od` preset
// (`view.metadata.flowmap`) as flowmap.gl layers.
//
// Selection (stored in the view conf, as other presets do):
//   - clicking a location or cluster selects it; clicking it again clears;
//   - otherwise, conf.data.escopo === 'municipio' selects the municipio
//     chosen in the UI;
//   - conf.data.sentido sets the flowmap.gl location filter mode.
//
export function FlowmapOverlay({ views, municipioId, viewConfDispatch }) {
  const [hoverInfo, setHoverInfo] = useState(null)

  const flowmapViews = useMemo(
    () => (views || []).filter((view) => view?.metadata?.flowmap?.data),
    [views],
  )

  const layers = useMemo(
    () =>
      flowmapViews.map((view) => {
        const { data, getClusterName, style } = view.metadata.flowmap
        const confData = view.conf?.data || {}

        const clicked = confData.selectedLocations?.length
          ? confData.selectedLocations
          : null

        const selectedLocations =
          clicked ||
          (confData.escopo === 'municipio' && municipioId
            ? [String(municipioId)]
            : null)

        return new FlowmapLayer({
          id: `flowmap__${view.id}`,
          data,
          ...style,
          filter: selectedLocations
            ? {
                selectedLocations,
                locationFilterMode: confData.sentido || 'ALL',
              }
            : undefined,
          pickable: true,
          getLocationId: (loc) => loc.id,
          getLocationLat: (loc) => loc.lat,
          getLocationLon: (loc) => loc.lon,
          getLocationName: (loc) => loc.name,
          ...(getClusterName ? { getLocationClusterName: getClusterName } : {}),
          getFlowOriginId: (flow) => flow.o,
          getFlowDestId: (flow) => flow.d,
          getFlowMagnitude: (flow) => flow.v,
          onHover: (info) => setHoverInfo(info?.object ? info : null),
          onClick: (info) => {
            if (info?.object?.type !== 'location') {
              return
            }

            const locationId = info.object.id
            const isSame =
              clicked && clicked.length === 1 && clicked[0] === locationId

            viewConfDispatch({
              type: 'SET_VIEW',
              payload: {
                viewConf: {
                  ...view.conf,
                  data: {
                    ...confData,
                    selectedLocations: isSame ? [] : [locationId],
                  },
                },
              },
            })
          },
        })
      }),
    [flowmapViews, municipioId, viewConfDispatch],
  )

  //
  // HoverTooltip measures itself on the first render and only positions
  // (and shows) itself on the next one; the map's own tooltip gets that from
  // continuous mouse moves, but deck.gl may fire a single hover event.
  //
  const [, forceRender] = useReducer((count) => count + 1, 0)
  useLayoutEffect(() => {
    if (hoverInfo) {
      forceRender()
    }
  }, [hoverInfo])

  const tooltipSections = hoverInfo ? _tooltipSections(hoverInfo) : null

  return (
    <>
      <DeckOverlay layers={layers} />
      {tooltipSections && (
        <HoverTooltip
          position={[hoverInfo.x, hoverInfo.y]}
          dataSections={tooltipSections}
          style={{ zIndex: 99999 }}
        />
      )}
    </>
  )
}
