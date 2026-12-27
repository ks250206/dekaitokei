// The sky over Tokyo: where the sun and moon really are, and how that should look.
// Pure functions, no DOM and no WebGL, so the page and the fallback share one source of colour.
const RAD = Math.PI / 180;
const LAT = 35.681, LON = 139.767;
const {sin, cos, asin, atan2, PI} = Math;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => (x = clamp((x - a) / (b - a)), x * x * (3 - 2 * x));
const wrap = a => a - 2 * PI * Math.round(a / (2 * PI));

// East, up and north components of the direction to a body at ecliptic longitude l, latitude b.
function direction(l, b, tilt, d) {
  const ra = atan2(sin(l) * cos(tilt) - Math.tan(b) * sin(tilt), cos(l));
  const dec = asin(sin(b) * cos(tilt) + cos(b) * sin(tilt) * sin(l));
  const hour = wrap((280.46061837 + 360.98564736629 * d + LON) * RAD - ra), lat = LAT * RAD;
  return {hour, at: [
    -cos(dec) * sin(hour),
    sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(hour),
    cos(lat) * sin(dec) - sin(lat) * cos(dec) * cos(hour),
  ]};
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Low-precision almanac formulae: about 0.01° for the sun and 0.3° for the moon.
export function almanac(ms) {
  const d = ms / 86400000 - 10957.5;
  const tilt = (23.439 - 4e-7 * d) * RAD;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const sun = direction((280.459 + 0.98564736 * d + 1.915 * sin(g) + 0.02 * sin(2 * g)) * RAD, 0, tilt, d);
  const M = (134.963 + 13.064993 * d) * RAD, F = (93.272 + 13.22935 * d) * RAD, D = (297.850 + 12.190749 * d) * RAD;
  const moonLon = 218.316 + 13.176396 * d + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + 0.658 * sin(2 * D) + 0.214 * sin(2 * M) - 0.186 * sin(g);
  const moon = direction(moonLon * RAD, 5.128 * sin(F) * RAD, tilt, d).at;
  const altitude = asin(moon[1]);
  // The lit limb faces the sun: its angle on the disc, with east to the right and the zenith up.
  const azimuth = atan2(moon[0], -moon[2]); // from due south, positive toward the east
  const east = [cos(azimuth), 0, sin(azimuth)];
  const up = [-sin(altitude) * sin(azimuth), cos(altitude), sin(altitude) * cos(azimuth)];
  return {
    elevation: asin(sun.at[1]) / RAD, hour: sun.hour,
    moon: {
      azimuth: azimuth / RAD,
      altitude: altitude / RAD - 0.95 * cos(altitude), // parallax: seen from Tokyo, not the Earth's centre
      light: [dot(sun.at, east), dot(sun.at, up), -dot(sun.at, moon)],
    },
  };
}

const hex = s => [1, 3, 5].map(i => {
  const v = parseInt(s.slice(i, i + 2), 16) / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
export const css = c => '#' + c.map(v => {
  v = clamp(v);
  return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0');
}).join('');

// Colour script, keyed by solar elevation in degrees. Dawn is rose and clear, dusk is amber and violet.
const COLOURS = ['top', 'mid', 'low', 'limb', 'glow', 'sun', 'ink0', 'ink1', 'ink2'];
const NUMBERS = ['glowing', 'lit', 'stars', 'scrim'];
const key = (elevation, colours, numbers) => {
  const k = {elevation};
  colours.split(' ').forEach((c, i) => { k[COLOURS[i]] = hex('#' + c); });
  numbers.forEach((n, i) => { k[NUMBERS[i]] = n; });
  return k;
};
const NIGHT = [
  //        top    mid    low    limb   glow   sun    digits
  key(-20, '01030b 03081a 071c46 2f8bff 123a86 9fc4ff e5fbff 97deff 4ca6ff', [0, -1, 1, .25]),
];
const AM = [...NIGHT,
  key(-12, '040a20 091540 1c3476 5a9cff c0583c ffb48a eafaff a6dcff 6aaeff', [.25, -.75, .8, .3]),
  key(-6,  '0c1a48 1f2c6c 6e4a7c ffa070 ff7d48 ffa878 fff2ea ffd2bd ff9f94', [.7, -.4, .3, .5]),
  key(-1,  '16336f 2f3f7a a9687e ffc890 ff9450 ffb684 fff6ea ffdcb8 ffb493', [1, -.08, .06, .8]),
  key(4,   '193f7e 335690 c08a8c ffe6b8 ffb368 ffd2a0 fff8e6 ffe6b8 ffcd9a', [.85, .22, 0, .92]),
  key(12,  '164488 2a63a2 a8bfd0 fff3d6 ffd08a ffe6c4 fffae2 ffebae ffd98a', [.72, .5, 0, .9]),
  key(24,  '0b3580 2060ac 7db9e2 effaff ffeec8 fff6ea fffbe0 ffe98c ffd052', [.26, .85, 0, .75]),
  key(50,  '092f7a 195bad 74b6e6 ecf9ff fff6e0 ffffff fffbe0 ffe98c ffd052', [.08, 1, 0, .7]),
];
const PM = [...NIGHT,
  key(-12, '040718 0c0f34 2b2358 7a6cf0 b83a3c ff9a78 f2f4ff c0ccff 8f9cff', [.25, -.75, .8, .3]),
  key(-6,  '0c1138 2a2158 7e2f58 ff7a4c ff4f2c ff8a5a fff0e4 ffc6a0 ff8d72', [.75, -.4, .3, .5]),
  key(-1,  '172455 3f2b5e b84a4c ffb066 ff6a24 ff9450 fff3dc ffd29a ffac6a', [1.05, -.08, .06, .8]),
  key(4,   '1a3064 433f70 bd6a48 ffd68c ff9434 ffb668 fff6da ffdc9c ffbb6a', [.9, .22, 0, .92]),
  key(12,  '183f7e 365d92 c3ac88 ffecbc ffbe62 ffdca4 fff9da ffe496 ffcc6a', [.72, .5, 0, .9]),
  key(24,  '0c367e 2460a8 88b8d8 f8faf0 ffe9b8 fff2dc fffbe0 ffe98c ffcc50', [.2, .85, 0, .75]),
  AM.at(-1),
];
const mix = (a, b, t) => a + (b - a) * t;
function blend(a, b, t) {
  const out = {};
  for (const c of COLOURS) out[c] = a[c].map((v, i) => mix(v, b[c][i], t));
  for (const n of NUMBERS) out[n] = mix(a[n], b[n], t);
  return out;
}
function track(keys, elevation) {
  const i = Math.max(1, keys.findIndex(k => k.elevation >= elevation));
  const [a, b] = elevation >= keys.at(-1).elevation ? [keys.at(-2), keys.at(-1)] : [keys[i - 1], keys[i]];
  return blend(a, b, clamp((elevation - a.elevation) / (b.elevation - a.elevation)));
}
export function skyAt(ms) {
  const now = almanac(ms);
  const evening = smooth(-25 * RAD, 25 * RAD, now.hour);
  const look = blend(track(AM, now.elevation), track(PM, now.elevation), evening);
  return {...now, ...look, side: now.hour < 0 ? 1 : -1, evening};
}
