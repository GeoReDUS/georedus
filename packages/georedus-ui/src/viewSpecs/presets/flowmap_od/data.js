import { csvParse } from 'd3'

//
// Hierarchy levels used to cluster locations as the map zooms out, from the
// finest (just above the leaf locations) to the coarsest. Each level reads
// the group code and name from the location row returned by `locations_url`.
//
export const CLUSTER_HIERARCHY = [
  {
    key: 'rgi',
    codeKey: 'cd_rgi',
    name: (row) => `Região imediata ${row.nm_rgi}`,
  },
  {
    key: 'rgint',
    codeKey: 'cd_rgint',
    name: (row) => `Região intermediária ${row.nm_rgint}`,
  },
  {
    key: 'uf',
    codeKey: 'cd_uf',
    name: (row) => row.sigla_uf,
  },
]

//
// Map zoom up to which each level is shown (flowmap.gl picks the first level
// whose zoom is >= the current map zoom). Leaf locations (municipios) are
// shown from `municipio` onwards.
//
export const DEFAULT_CLUSTER_ZOOMS = {
  uf: 4,
  rgint: 5,
  rgi: 7,
  municipio: 8,
}

const CACHE_MAX_ENTRIES = 4
const CACHE = new Map()

async function _fetchOk(url, init) {
  const res = await fetch(url, init)

  if (!res.ok) {
    throw new Error(`flowmap_od: ${res.status} ao buscar ${url}`)
  }

  return res
}

//
// Weighted center of a set of nodes. Weights are the total flows (in + out)
// of each node, as in flowmap.gl's own clustering; when a group has no flows
// at all, falls back to the plain mean.
//
function _center(nodes) {
  const total = nodes.reduce((acc, node) => acc + node.weight, 0)

  if (total > 0) {
    return {
      lat: nodes.reduce((acc, n) => acc + n.lat * n.weight, 0) / total,
      lon: nodes.reduce((acc, n) => acc + n.lon * n.weight, 0) / total,
    }
  }

  return {
    lat: nodes.reduce((acc, n) => acc + n.lat, 0) / nodes.length,
    lon: nodes.reduce((acc, n) => acc + n.lon, 0) / nodes.length,
  }
}

//
// Builds flowmap.gl `clusterLevels` from the administrative hierarchy:
// one level per hierarchy entry, each cluster listing as `children` the ids
// of the nodes of the level immediately below (municipios for the first
// level).
//
export const coordsKey = ([lon, lat]) => `${lon},${lat}`

const _leavesKey = (leafIds) => [...leafIds].sort().join(',')

export function buildClusterLevels(rows, weightById, clusterZooms) {
  const zooms = { ...DEFAULT_CLUSTER_ZOOMS, ...(clusterZooms || {}) }

  //
  // flowmap.gl overwrites cluster names and only hands the cluster's leaf ids
  // to `getLocationClusterName`, so names are looked up by leaf set. When two
  // levels share the same leaves (e.g. a região intermediária with a single
  // região imediata), the finer level's name is kept.
  //
  const clusterNameByLeaves = new Map()

  //
  // Node graph across levels, used to find which node on screen stands for a
  // selected location (the location itself, a cluster containing it, or the
  // locations inside a selected cluster)
  //
  const coordsById = new Map()
  const parentById = new Map()
  const childrenById = new Map()

  for (const row of rows) {
    coordsById.set(row.id, [row.lon, row.lat])
  }

  let lowerNodes = rows.map((row) => ({
    id: row.id,
    row,
    lat: row.lat,
    lon: row.lon,
    weight: weightById.get(row.id) || 0,
    leaves: [row.id],
  }))

  const levels = [
    {
      zoom: zooms.municipio,
      nodes: lowerNodes.map(({ id, lat, lon }) => ({
        id,
        zoom: zooms.municipio,
        lat,
        lon,
      })),
    },
  ]

  for (const level of CLUSTER_HIERARCHY) {
    const zoom = zooms[level.key]
    const groups = new Map()

    for (const node of lowerNodes) {
      const code = node.row[level.codeKey]
      const groupId = `${level.key}:${code}`

      if (!groups.has(groupId)) {
        groups.set(groupId, { id: groupId, row: node.row, members: [] })
      }

      groups.get(groupId).members.push(node)
    }

    const nodes = [...groups.values()].map((group) => {
      const leaves = group.members.flatMap((m) => m.leaves)
      const center = _center(group.members)

      coordsById.set(group.id, [center.lon, center.lat])
      childrenById.set(
        group.id,
        group.members.map((m) => m.id),
      )
      for (const member of group.members) {
        parentById.set(member.id, group.id)
      }

      const name = level.name(group.row)
      const key = _leavesKey(leaves)

      if (!clusterNameByLeaves.has(key)) {
        clusterNameByLeaves.set(key, name)
      }

      return {
        id: group.id,
        row: group.row,
        weight: group.members.reduce((acc, m) => acc + m.weight, 0),
        children: group.members.map((m) => m.id),
        leaves,
        name,
        ...center,
      }
    })

    levels.push({
      zoom,
      nodes: nodes.map(({ id, name, lat, lon, children }) => ({
        id,
        name,
        zoom,
        lat,
        lon,
        children,
      })),
    })

    lowerNodes = nodes
  }

  const getClusterName = (leafIds) =>
    clusterNameByLeaves.get(_leavesKey(leafIds)) ||
    `${leafIds.length} municípios`

  //
  // Coordinates ("lon,lat") of every node related to the selected ids: the
  // nodes themselves, the clusters containing them and the nodes inside them.
  // Whatever the clustering level on screen, the selection is drawn on the
  // circles found at these coordinates.
  //
  const getSelectionCoordKeys = (ids) => {
    const keys = new Set()
    const addKey = (id) => {
      const coords = coordsById.get(id)
      if (coords) {
        keys.add(coordsKey(coords))
      }
    }

    for (const id of ids || []) {
      for (let node = id; node; node = parentById.get(node)) {
        addKey(node)
      }

      const stack = [...(childrenById.get(id) || [])]
      while (stack.length) {
        const node = stack.pop()
        addKey(node)
        stack.push(...(childrenById.get(node) || []))
      }
    }

    return keys
  }

  //
  // Node ids at a given "lon,lat" (a single-member cluster shares its
  // member's position, so there may be more than one)
  //
  const idsByCoordsKey = new Map()
  for (const [id, coords] of coordsById) {
    const key = coordsKey(coords)
    idsByCoordsKey.set(key, [...(idsByCoordsKey.get(key) || []), id])
  }
  const getIdsAtCoords = (key) => idsByCoordsKey.get(key) || []

  return {
    clusterLevels: levels,
    getClusterName,
    getSelectionCoordKeys,
    getIdsAtCoords,
  }
}

async function _load({ flowsUrl, locationsUrl, clusterZooms }) {
  const [flowsText, locationRows] = await Promise.all([
    _fetchOk(flowsUrl, { headers: { Accept: 'text/csv' } }).then((res) =>
      res.text(),
    ),
    _fetchOk(locationsUrl).then((res) => res.json()),
  ])

  //
  // Flows CSV columns: o (origin id), d (destination id), v (magnitude).
  // Pairs with o === d are the location's internal flow (people who live and
  // work/study in it): flowmap.gl counts them in the location totals (circle
  // sizes and tooltip) and does not draw them as lines.
  //
  const flows = csvParse(flowsText, (row) => ({
    o: row.o,
    d: row.d,
    v: +row.v,
  })).filter((flow) => flow.v > 0)

  const rows = locationRows
    .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lon))
    .map((row) => ({ ...row, id: String(row.id) }))

  //
  // Cluster centers are weighted by flows crossing municipal borders only, so
  // they stay where the exchanges happen
  //
  const weightById = new Map()
  for (const flow of flows) {
    if (flow.o === flow.d) {
      continue
    }

    weightById.set(flow.o, (weightById.get(flow.o) || 0) + flow.v)
    weightById.set(flow.d, (weightById.get(flow.d) || 0) + flow.v)
  }

  const locations = rows.map((row) => ({
    id: row.id,
    name: row.nm_mun,
    lat: row.lat,
    lon: row.lon,
  }))

  const {
    clusterLevels,
    getClusterName,
    getSelectionCoordKeys,
    getIdsAtCoords,
  } = buildClusterLevels(rows, weightById, clusterZooms)

  return {
    data: { locations, flows, clusterLevels },
    getClusterName,
    getSelectionCoordKeys,
    getIdsAtCoords,
  }
}

//
// Loads and prepares the flowmap data once per configuration. The view
// pipeline re-resolves the metadata stage on any app change (zoom bucket,
// map bounds...), so both the download and the derived structures are
// cached here and keep a stable identity for the deck.gl layer.
//
export function loadFlowmapData(options) {
  const key = JSON.stringify(options)

  if (!CACHE.has(key)) {
    const promise = _load(options).catch((err) => {
      CACHE.delete(key)
      throw err
    })

    CACHE.set(key, promise)

    while (CACHE.size > CACHE_MAX_ENTRIES) {
      CACHE.delete(CACHE.keys().next().value)
    }
  }

  return CACHE.get(key)
}
