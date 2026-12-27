// GLSL for the backdrop, the studio reflections and the final grade.
export const QUAD = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';

const NOISE = `
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash2(vec2 p){ return vec2(hash(p), hash(p + 71.7)); }`;

/* The backdrop is traced analytically. Everything on the globe is addressed by
   (azimuth, nadir angle) as seen from the camera, which is also how the maps were baked:
   resolution follows the picture instead of the planet. */
export const BACKDROP = `
varying vec2 vUv;
uniform sampler2D tDay, tNight, tRelief, tClouds, tMoon, tNebula;
uniform vec2 uTan, uMoonAt;
uniform float uPitch, uLimb, uPixel, uTime, uCloudTime, uGlowing, uLit, uStars;
uniform vec3 uDrift, uTop, uMid, uLow, uEdge, uGlow, uSunColour, uSun, uLight;
uniform vec3 uMoon, uMoonLight; // uMoon: fullness, glow, radius
const float ETA0 = ${(47.5 * Math.PI / 180).toFixed(8)};
const float RATIO = ${((6371 + 900) / 6371).toFixed(8)};
${NOISE}
float cloudLayer(vec2 uv, float phase, float row){
  uv.x += (fract(phase) - .5) * -.07;
  return texture2D(tClouds, vec2(uv.x, (clamp(uv.y, .004, .996) + row) * .5)).r;
}
// Two real skies drift east and dissolve into each other.
float clouds(vec2 uv){
  float t = uCloudTime / 260. + .5, w = smoothstep(.12, .88, abs(fract(t) * 2. - 1.));
  return cloudLayer(uv, t, 1.) * (1. - w) + cloudLayer(uv, t + .5, 0.) * w;
}
vec3 stars(vec2 p, float scale, float density){
  vec2 g = p * scale, id = floor(g), f = fract(g);
  vec2 r = hash2(id);
  if (r.x > density) return vec3(0.);
  vec2 c = .35 + .3 * hash2(id + 13.1);
  float mag = pow(hash(id + 5.3), 7.), d = length(f - c) / scale;
  float size = max(uPixel * .75, .00052 + .0011 * mag);
  float tw = .78 + .22 * sin(uTime * (1. + 3. * r.y) + r.y * 40.);
  float core = exp(-d * d / (size * size)) + mag * .035 * exp(-d * scale * 14.) * smoothstep(.34, .1, d * scale);
  vec3 tint = mix(vec3(1., .78, .6), vec3(.68, .82, 1.), hash(id + 9.2));
  return tint * core * tw * (.16 + 2.6 * mag);
}
void main(){
  vec2 p = (vUv * 2. - 1.) * uTan;
  float cr = cos(uDrift.z), sr = sin(uDrift.z);
  p = mat2(cr, sr, -sr, cr) * p + uDrift.xy;
  float cp = cos(uPitch), sp = sin(uPitch);
  vec3 d = normalize(vec3(p.x, p.y * cp - sp, cp + p.y * sp)); // right, up, forward over the ground
  float az = atan(d.x, d.z), eta = acos(-d.y), a = eta - uLimb;
  float sunA = az - uSun.x;
  float toward = exp(-sunA * sunA / .42);

  /* sky */
  float h = max(a, 0.);
  vec3 sky = mix(uTop, uMid, exp(-h * h / .11));
  sky = mix(sky, uLow, exp(-h / .046) * mix(.72, 1., toward));
  sky *= mix(1., mix(.80, 1.10, toward), min(1., uGlowing));
  sky += uGlow * uGlowing * (.62 * toward * exp(-h / .036) + .12 * exp(-sunA * sunA / .16) * exp(-h / .085));
  sky = mix(sky, uEdge, exp(-h / .0125) * mix(.55, .92, toward));
  sky += uEdge * exp(-h / .0036) * .55;
  // airglow, the faint green shell seen from orbit at night
  sky += vec3(.10, .34, .20) * .16 * uStars * exp(-pow((h - .034) / .0085, 2.));
  vec2 sunP = vec2(sunA * .88, (a - uSun.y));
  float r2 = dot(sunP, sunP);
  vec3 sunLight = uSunColour * uSun.z * (.00020 / (r2 + .00010) * .6 + .024 / (sqrt(r2) + .05) * exp(-r2 * 12.) * min(1., .35 + uGlowing));
  float disc = smoothstep(.0098, .0082, sqrt(r2)) * uSun.z;
  float up = smoothstep(-.014, .012, uSun.y);
  if (a > 0.) {
    float clear = uStars * smoothstep(.0, .10, a);
    // from up here the stars never quite go out: by day they survive in the dark upper sky
    float starlight = max(clear, .75 * smoothstep(.12, .42, a));
    vec3 nb = texture2D(tNebula, vec2(.5 + p.x * .52 + .012 * sin(uTime * .021), .5 + (p.y - .16) * 1.55 + .012 * cos(uTime * .017))).rgb
            * texture2D(tNebula, vec2(.5 + p.x * .52, .5 + (p.y - .16) * 1.55)).a;
    sky += nb * .62 * clear * smoothstep(.02, .24, a);
    sky += (stars(p, 27., .34) + stars(p + 3.7, 58., .36) * .6 + stars(p - 8.1, 11., .30) * 1.3) * starlight;
    // meteors: one short streak in every slow cycle
    for (int i = 0; i < 2; i++) {
      float cyc = uTime / (19. + 12. * float(i)) + .37 * float(i), n = floor(cyc), t = fract(cyc) * 24.;
      if (n > 0. && t < 1.) {
        vec2 o = vec2((hash(vec2(n, 3.)) - .5) * 1.5 * uTan.x, uTan.y * (.35 + .5 * hash(vec2(n, 8.))));
        vec2 dir = normalize(vec2(-1., -.42)), q = p - o - dir * t * .42;
        float along = -dot(q, dir), across = dot(q, vec2(-dir.y, dir.x));
        sky += vec3(.75, .88, 1.) * 1.6 * clear * sin(t * 3.1416) * step(0., along) * exp(-along / .055) * exp(-across * across / (uPixel * uPixel * 1.6));
      }
    }
  }
  vec2 m = (p - uMoonAt) / uMoon.z; float mr = dot(m, m);
  if (mr < 60.) {
    float inside = smoothstep(1., 1. - 2. * uPixel / uMoon.z, sqrt(mr));
    vec3 n = vec3(m, sqrt(max(0., 1. - mr)));
    float lit = smoothstep(-.05, .22, dot(n, uMoonLight));
    // low over the horizon it reddens like the sun does
    vec3 air = mix(vec3(1.), vec3(1., .60, .34), exp(-h / .045));
    vec3 face = vec3(1., .96, .88) * air * pow(texture2D(tMoon, m * .5 + .5).r, 1.7) * 1.9 * (lit + .02);
    sky = mix(sky, face, inside * mix(lit * .94, 1., uStars));
    sky += vec3(.55, .68, 1.) * air * uMoon.y * uMoon.x * (1. - inside) * .09 * exp(-(sqrt(mr) - 1.) * .75);
  }
  sky += (sunLight + disc * vec3(18., 16.5, 14.)) * mix(.25, 1., up);

  /* earth */
  vec3 ground = vec3(0.);
  float edge = smoothstep(-uPixel * 1.2, uPixel * .4, a);
  if (edge < 1.) {
    float e = min(eta, uLimb - 1e-5), zen = asin(min(RATIO * sin(e), 1.)), rho = zen - e, mu = cos(zen);
    vec3 n = vec3(sin(rho) * sin(az), cos(rho), sin(rho) * cos(az));
    float v = (e - ETA0) / (uLimb - ETA0);
    vec2 uv = vec2(.5 + az / 1.88495559, v), cv = vec2(.5 + az / 2.30383461, v);
    float s = sign(uLight.x + 1e-4);
    vec3 albedo = texture2D(tDay, uv).rgb;
    float slope = texture2D(tRelief, uv).r - .5;
    float lamps = pow(texture2D(tNight, uv).r, 2.2), bleed = pow(texture2D(tNight, uv, 4.5).r, 1.8);
    float low = 1. - smoothstep(.2, .9, uLit);
    float c = clouds(cv), ahead = clouds(cv + vec2(.0030 * uLight.x, .006 * uLight.z)), shadow = clouds(cv + vec2(.0045 * uLight.x, .004));

    // local daylight: the side of the globe nearer the sun wakes first
    float local = uLit + (dot(n.xz, vec2(sin(uSun.x), cos(uSun.x))) - .30) * 1.5 * min(1., uGlowing * 1.4);
    float dayl = smoothstep(-.30, .55, local);
    vec3 light = mix(uGlow, uSunColour, smoothstep(.0, .75, local)) * dayl * 1.45;
    vec3 fill = mix(vec3(.006, .013, .035), uMid * .42 + uLow * .10, smoothstep(-.7, .3, uLit));
    float relief = clamp(1. + slope * uLight.x * -3.4 * mix(.55, 1.2, low), .25, 2.1);
    float land = smoothstep(.0, .05, albedo.g * 1.15 - albedo.b);
    albedo = mix(albedo * vec3(.75, 1.12, 1.45), albedo, land);
    vec3 surface = albedo * (mix(light, vec3(dot(light, vec3(.3, .5, .2))), (1. - land) * .6) * relief * (1. - shadow * .62) + fill * 1.25);
    // sun glitter on the sea
    vec3 view = -d, sun3 = normalize(vec3(sin(uSun.x), .02 + uSun.y - 1.5707963 + uLimb + .34, cos(uSun.x)));
    float gl = pow(max(0., dot(n, normalize(view + sun3))), 420.) * .8 + pow(max(0., dot(n, normalize(view + sun3))), 90.) * .16;
    surface += uSunColour * gl * 1.5 * smoothstep(.13, .02, uSun.y) * (1. - land) * (1. - shadow * .8) * up * uSun.z;
    surface += uLow * (1. - land) * pow(1. - mu, 4.) * .35 * dayl;

    // clouds: lit on the side facing the sun, translucent at the rim
    float thick = clamp((c - ahead) * 1.7 * mix(.8, 1.7, low) + .80, .22, 1.35);
    vec3 deck = (light * mix(1.15, .92, 1. - low) * thick + fill * 1.2) + uGlow * uGlowing * toward * .22 * (1. - c) * dayl;
    deck += vec3(.018, .030, .062) * (1. - dayl);
    float cover = c * mix(.72, .95, dayl);

    // cities, seen through and scattered by the cloud
    float dark = 1. - smoothstep(-.34, .30, local);
    vec3 warm = mix(vec3(1., .47, .13), vec3(1., .82, .52), smoothstep(.12, .8, lamps));
    surface += warm * (lamps * 2.7 + bleed * .16) * dark * mix(.5, 1., smoothstep(0., .2, mu));
    deck += vec3(1., .58, .24) * bleed * .38 * dark;
    ground = mix(surface, deck, cover);

    // aerial perspective toward the limb
    float air = exp(-mu / .115), veil = exp(-mu / .26) * mix(.30, .44, 1. - low);
    vec3 haze = mix(uLow, uEdge, air) * mix(.62, 1., toward);
    vec3 blue = mix(vec3(.02, .10, .34), mix(uMid * 1.25, uLow, .30 + .45 * (1. - low)), dayl);
    ground = mix(ground, blue, veil * mix(.55, .9, dayl));
    ground = mix(ground, haze, air * .86) + uEdge * exp(-mu / .035) * .30;
    ground += uSunColour * uSun.z * up * .010 / (r2 + .012) * .28;
  }
  gl_FragColor = vec4(min(mix(ground, sky, edge), vec3(24.)), 1.);
}`;

/* Reflections for the metal: the sky ahead, the Earth below, and softboxes behind the viewer. */
export const STUDIO = `
varying vec3 vDir;
uniform vec3 uTop, uMid, uLow, uEdge, uGlow, uSunColour;
uniform float uGlowing, uSide, uDay;
float softbox(vec3 d, vec3 at, vec2 size, float soft){
  vec3 f = normalize(at), r = normalize(cross(vec3(0., 1., 0.), f)), u = cross(f, r);
  if (dot(d, f) < 0.) return 0.;
  vec2 q = abs(vec2(dot(d, r), dot(d, u)) / dot(d, f)) - size;
  return smoothstep(soft, -soft, max(q.x, q.y));
}
void main(){
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 night = vec3(.030, .055, .13);
  vec3 c = mix(uMid, uTop, smoothstep(.1, .8, y)) * .7 + night * .5;
  c = mix(c, uLow * .85 + night, exp(-max(y, 0.) / .16));
  vec3 below = mix(vec3(.008, .018, .05), uMid * .30, uDay);
  c = mix(below, c, smoothstep(-.03, .015, y));
  c += uEdge * exp(-abs(y) / .022) * .9;
  float sun = max(0., dot(d, normalize(vec3(uSide * .9 + .05, .22, -.55))));
  c += (uGlow * uGlowing * pow(sun, 3.) + uSunColour * uDay * pow(sun, 60.) * 6.);
  vec3 warm = mix(vec3(.80, .90, 1.), uSunColour, .55), cool = mix(vec3(.55, .74, 1.), uMid * 1.6 + .25, .5 * uDay);
  c += warm * 3.4 * softbox(d, vec3(-.25, 1., .55), vec2(.85, .20), .05);
  c += warm * 2.2 * softbox(d, vec3(1.0 * sign(uSide + .001), .25, .6), vec2(.11, .85), .04);
  c += cool * 1.5 * softbox(d, vec3(-1.0 * sign(uSide + .001), .05, .35), vec2(.20, .75), .06);
  c += cool * .85 * softbox(d, vec3(.1, -.9, .75), vec2(1.3, .085), .03);
  // the side walls look past the numerals: give them bands to turn through
  float az = atan(d.x, -d.z), back = smoothstep(.35, -.25, d.z);
  c += cool * back * (pow(.5 + .5 * sin(az * 7. + 1.1), 7.) * 1.15 + pow(.5 + .5 * sin(az * 13. - .6), 12.) * .5) * smoothstep(-.75, .1, y);
  c += cool * back * 1.0 * exp(-pow((y + .62) / .10, 2.)) + warm * back * .5 * exp(-pow((y + .30) / .05, 2.));
  gl_FragColor = vec4(c, 1.);
}`;

export const BRIGHT = `
varying vec2 vUv; uniform sampler2D tBack, tFront; uniform vec2 uTexel;
vec3 pick(vec2 uv){
  vec4 f = texture2D(tFront, uv); vec3 b = min(texture2D(tBack, uv).rgb, vec3(12.)) * (1. - f.a);
  float lb = max(b.r, max(b.g, b.b)), lf = max(f.r, max(f.g, f.b));
  return b * smoothstep(.62, 1.5, lb) + f.rgb * smoothstep(1.12, 1.9, lf) * .5;
}
void main(){
  vec3 c = pick(vUv + uTexel * vec2(-.25)) + pick(vUv + uTexel * vec2(.25)) + pick(vUv + uTexel * vec2(-.25, .25)) + pick(vUv + uTexel * vec2(.25, -.25));
  gl_FragColor = vec4(c * .25, 1.);
}`;
export const DOWN = `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel;
void main(){ gl_FragColor = .25 * (texture2D(tMap, vUv + uTexel) + texture2D(tMap, vUv - uTexel)
  + texture2D(tMap, vUv + vec2(uTexel.x, -uTexel.y)) + texture2D(tMap, vUv + vec2(-uTexel.x, uTexel.y))); }`;
export const UP = `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel; uniform float uGain;
void main(){
  vec4 o = uTexel.xyxy * vec4(1., 1., -1., 0.);
  vec3 c = texture2D(tMap, vUv).rgb * 4.
    + 2. * (texture2D(tMap, vUv + o.xw).rgb + texture2D(tMap, vUv + o.zw).rgb + texture2D(tMap, vUv + o.wy).rgb + texture2D(tMap, vUv - o.wy).rgb)
    + texture2D(tMap, vUv + o.xy).rgb + texture2D(tMap, vUv - o.xy).rgb + texture2D(tMap, vUv + o.zy).rgb + texture2D(tMap, vUv - o.zy).rgb;
  gl_FragColor = vec4(c / 16. * uGain, 1.);
}`;
export const BLUR = `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uStep;
void main(){
  float a = texture2D(tMap, vUv).a * .227;
  a += (texture2D(tMap, vUv + uStep * 1.385).a + texture2D(tMap, vUv - uStep * 1.385).a) * .3162;
  a += (texture2D(tMap, vUv + uStep * 3.231).a + texture2D(tMap, vUv - uStep * 3.231).a) * .0703;
  gl_FragColor = vec4(a);
}`;

/* Composite, lens and grade. */
export const FINISH = `
varying vec2 vUv;
uniform sampler2D tBack, tFront, tBloom, tShade;
uniform vec2 uTan, uResolution, uShadeOffset;
uniform float uTime, uScrim, uGrain;
uniform vec4 uText[3], uFlare; uniform vec3 uPool;
uniform vec3 uShadow, uSunColour;
${NOISE}
vec3 shoulder(vec3 x, float k){ return mix(x, k + (1. - k) * (1. - exp(-(x - k) / (1. - k))), step(k, x)); }
vec3 encode(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main(){
  float aspect = uTan.x / uTan.y;
  vec3 c = texture2D(tBack, vUv).rgb;
  // negative fill: the numerals and captions darken the air immediately behind them
  float pool = 0., behind = 0.;
  for (int i = 0; i < 3; i++) {
    vec2 q = (vUv - uText[i].xy) * vec2(aspect, 1.), z = uText[i].zw * vec2(1.02, .55);
    behind = max(behind, exp(-pow(abs(q.x) / (z.x + .02), 8.) - pow(abs(q.y) / (z.y + .014), 4.)));
    pool = 1. - (1. - pool) * (1. - uPool[i] * exp(-pow(abs(q.x) / (z.x + .05), 4.) - pow(abs(q.y) / (z.y + .038), 2.)));
  }
  float shade = texture2D(tShade, vUv + uShadeOffset).a;
  float k = 1. - (1. - pool * uScrim) * (1. - smoothstep(0., .62, shade) * mix(.45, .86, uScrim));
  c = mix(c, min(c, vec3(1.6)) * .20 + uShadow * .7, k);
  // whatever drifts behind a caption or numeral, the moon included, may not outshine it
  behind = max(behind, smoothstep(.004, .10, shade));
  c *= mix(1., min(1., .15 / max(dot(c, vec3(.2126, .7152, .0722)), 1e-4)), behind);

  vec4 f = texture2D(tFront, vUv);
  c = c * (1. - f.a) + min(f.rgb, vec3(4.));

  // lens: bloom and a restrained anamorphic streak
  vec3 bloom = texture2D(tBloom, vUv).rgb;
  c += bloom * .070 * (1. - f.a * .75) * (1. - k * .7);
  if (uFlare.z > .002) {
    vec2 p = (vUv * 2. - 1.) * uTan, q = p - uFlare.xy;
    float r = length(q), ang = atan(q.y, q.x);
    float rays = .5 + .5 * sin(ang * 8. + .4) * sin(ang * 14. + 2.1);
    vec3 l = uSunColour * (exp(-abs(q.y) / .0018) * exp(-abs(q.x) / .22) * .42 + (.55 + .45 * rays) * .0035 / (r + .012) * exp(-r * 16.));
    c += l * uFlare.z * (1. - f.a) * (1. - k * .85);
  }
  vec2 v = (vUv - .5) * vec2(min(aspect, 1.35), 1.);
  c *= mix(1. - .42 * smoothstep(.12, .85, dot(v, v) * 1.25), 1., f.a);
  c = encode(shoulder(c, mix(.68, .90, f.a)));
  float n = hash(gl_FragCoord.xy + fract(uTime * 7.13) * 311.) + hash(gl_FragCoord.yx + fract(uTime * 5.71) * 173.) - 1.;
  c += n * (.0055 + .010 * (1. - f.a) * (1. - dot(c, vec3(.333)))) * uGrain;
  gl_FragColor = vec4(c, 1.);
}`;
