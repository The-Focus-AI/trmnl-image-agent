// CTDOT municipality 31, WGS84. Simplified to 0.00025° (~28 m) for town-level reporting.
// https://gisportal.dot.ct.gov/server/rest/services/Datamart/CT_Municipalities/FeatureServer/0/query?where=MunicipalityNumber%3D31&outFields=Municipality&outSR=4326&f=geojson&geometryPrecision=5&maxAllowableOffset=0.00025
// A bounding box alone would include parts of Sharon, Kent and Goshen.
const boundary = [
  [-73.26274, 41.91648], [-73.36203, 41.91879], [-73.36123, 41.91795], [-73.36078, 41.91653],
  [-73.36108, 41.91086], [-73.35958, 41.90288], [-73.36097, 41.89832], [-73.36051, 41.89698],
  [-73.35913, 41.89599], [-73.35873, 41.89511], [-73.35863, 41.89197], [-73.35778, 41.88997],
  [-73.35777, 41.88784], [-73.35978, 41.88615], [-73.36426, 41.88490], [-73.36553, 41.88376],
  [-73.36590, 41.88232], [-73.36499, 41.87943], [-73.36536, 41.87478], [-73.36386, 41.87170],
  [-73.36353, 41.86954], [-73.36412, 41.86853], [-73.36595, 41.86885], [-73.36834, 41.86818],
  [-73.36920, 41.86684], [-73.36926, 41.86548], [-73.37086, 41.86438], [-73.37408, 41.86037],
  [-73.37446, 41.85821], [-73.37375, 41.85375], [-73.37401, 41.85289], [-73.37573, 41.85070],
  [-73.37516, 41.84917], [-73.37372, 41.84741], [-73.37401, 41.84598], [-73.37751, 41.83917],
  [-73.37804, 41.83715], [-73.38215, 41.83374], [-73.38416, 41.83086], [-73.38295, 41.82913],
  [-73.37832, 41.82540], [-73.37658, 41.82481], [-73.37456, 41.82522], [-73.37370, 41.82487],
  [-73.37201, 41.82299], [-73.37157, 41.82147], [-73.37275, 41.82012], [-73.37412, 41.81665],
  [-73.37691, 41.81391], [-73.38196, 41.81140], [-73.38402, 41.80930], [-73.38553, 41.80843],
  [-73.38911, 41.80696], [-73.39188, 41.80736], [-73.39460, 41.80532], [-73.39950, 41.79879],
  [-73.40177, 41.79658], [-73.40717, 41.79265], [-73.41486, 41.78143], [-73.30134, 41.77903],
  [-73.30010, 41.78166], [-73.29918, 41.78612], [-73.27170, 41.88641], [-73.26274, 41.91648],
];

const lons = boundary.map(([lon]) => lon);
const lats = boundary.map(([, lat]) => lat);
export const cornwallBounds = {
  swlat: Math.min(...lats), swlng: Math.min(...lons),
  nelat: Math.max(...lats), nelng: Math.max(...lons),
};

export function isCornwallPoint(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  // Count boundary crossings on a ray east from the observation.
  let inside = false;
  for (let i = 1; i < boundary.length; i++) {
    const [x1, y1] = boundary[i - 1];
    const [x2, y2] = boundary[i];
    if ((y1 > lat) === (y2 > lat)) continue;
    if (lon < x1 + (lat - y1) * (x2 - x1) / (y2 - y1)) inside = !inside;
  }
  return inside;
}
