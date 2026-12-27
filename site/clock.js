import {outlines, SLOTS, COLONS} from './glyphs.js';
import {skyAt, css} from './sky.js';

const $ = id => document.getElementById(id);
const svg = (tag, attrs, parent) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  parent.append(node);
  return node;
};

// SVG numerals: the first paint, and the fallback wherever WebGL 2 is unavailable.
// Oblique extrusion. All the surfaces of a digit share one vector outline.
const slots = SLOTS.map((x, i) => {
  const group = svg('g', {transform: 'translate(' + x + ' 4)', 'stroke-linejoin':'round'}, $('digits'));
  const id = 'glyph-' + i;
  const outline = svg('path', {id,'fill-rule':'evenodd'}, $('digits').querySelector('defs'));
  function layer(depth, fill, stroke, width) {
    const surface = svg('use', {
      x: depth * 0.4, y: depth, fill, stroke, 'stroke-width':width
    }, group);
    surface.setAttributeNS('http://www.w3.org/1999/xlink', 'href', '#' + id);
  }
  layer(18, '#0b1e42', '#142a50', 3);
  layer(16, 'url(#side)', 'url(#side)', 2);
  for (let d = 15; d > 0; d--) layer(d, 'url(#side)', 'url(#side)', 2);
  layer(1, 'url(#side)', '#244776', 3);
  layer(0, 'url(#bevel)', '#f0fbff', 2);
  layer(0, 'url(#face)', 'url(#bevel)', 5);
  return {group, outline};
});
const colons = COLONS.map(cx => {
  const group = svg('g', {}, $('digits'));
  for (const cy of [62, 132]) {
    svg('circle',{cx:cx+3,cy:cy+8,r:14,fill:'url(#side)'},group);
    svg('circle',{cx,cy,r:14,fill:'url(#face)',stroke:'url(#bevel)','stroke-width':1.4},group);
  }
  return group;
});
const ticks = Array.from({length:60}, () => $('ticks').appendChild(document.createElement('span')));
const pad = n => String(n).padStart(2, '0');
let offset = 0;
let timer;
let scene;

/* ---------- the sky ---------- */
// ?sky=06:30 or ?sky=2026-06-21T19:00 pins the backdrop to a moment (JST). The clock itself is unaffected.
const pinned = (() => {
  const value = new URLSearchParams(location.search).get('sky');
  if (!value) return NaN;
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  return Date.parse((value.includes('T') ? value : today + 'T' + value) + ':00+09:00');
})();
const LAPSE = 48000; // a whole day in 48 seconds
let lapse = 0, painted = -Infinity;
function paintSky() {
  let moment = pinned || Date.now() + offset;
  if (lapse) moment += (performance.now() - lapse) / LAPSE * 86400000;
  // The sun moves a quarter of a degree a minute; repaint every ten seconds.
  if (Math.abs(moment - painted) < 10000) return;
  painted = moment;
  const sky = skyAt(moment);
  scene?.setSky(sky);
  const style = document.documentElement.style;
  for (const name of ['top', 'mid', 'low', 'limb', 'ink0', 'ink1', 'ink2']) style.setProperty('--' + name, css(sky[name]));
  document.querySelector('meta[name=theme-color]').content = css(sky.top);
}
function playDay() {
  if (lapse) return;
  lapse = performance.now();
  document.body.classList.add('lapse');
  (function step(now) {
    if (now - lapse >= LAPSE) {
      lapse = 0;
      document.body.classList.remove('lapse');
      painted = -Infinity;
    } else requestAnimationFrame(step);
    paintSky();
  })(lapse);
}
function render() {
  clearTimeout(timer);
  const now = Date.now() + offset;
  const jst = new Date(now + 9 * 3600000);
  const sec = jst.getUTCSeconds();
  const showSeconds = $('seconds').checked;
  const fields = [jst.getUTCHours(), jst.getUTCMinutes()];
  if (showSeconds) fields.push(sec);
  const digits = fields.map(pad).join('');
  paintSky();
  scene?.setDigits(digits, performance.now());
  slots.forEach(({group, outline}, i) => {
    const digit = digits[i];
    if (!digit || group.dataset.value === digit) return;
    group.dataset.value = digit;
    outline.setAttribute('d', outlines[digit]);
  });
  $('time').dateTime = fields.map(pad).join(':');
  $('time').setAttribute('aria-label', $('time').dateTime);
  $('date').textContent = jst.getUTCFullYear() + '年 ' + (jst.getUTCMonth()+1) + '月 ' + jst.getUTCDate() + '日';
  $('weekday').textContent = '（' + '日月火水木金土'[jst.getUTCDay()] + '）';
  if (showSeconds) ticks.forEach((tick,i) => {
    tick.className = i < sec ? 'lit' : i === sec ? 'current' : '';
  });
  if (!document.hidden) timer = setTimeout(render, 1001 - now % 1000);
}

// HTTPS time endpoints used by NICT's JST clock. Reject stale echoes and slow samples.
const hosts = [
  '3fe5a5f690efc790d4764f1c528a4ebb89fa4168',
  '67495dde3b39c2991829589f0101ab7a035eecf5',
  '08a08e3a6edef4ba7a0c055a42d8e1ba2597f2b5'
];
async function sample(host) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3200);
  try {
    const start = Date.now();
    const response = await fetch('https://' + host + '.nict.go.jp/cgi-bin/json?' + start/1000, {
      cache:'no-store', signal:controller.signal, referrerPolicy:'no-referrer'
    });
    if (!response.ok) return;
    const data = await response.json();
    const rtt = Date.now() - start;
    if (rtt < 0 || rtt > 2000 || Math.round(data.it * 1000) !== start || !Number.isFinite(data.st)) return;
    return { rtt, correction: Math.round(data.st * 1000 - start - rtt/2) };
  } catch {
    return;
  } finally {
    clearTimeout(timeout);
  }
}

let retry, lastAttempt = -Infinity;
async function sync() {
  if ($('sync').disabled || document.hidden) return;
  clearTimeout(retry);
  lastAttempt = performance.now();
  $('sync').disabled = $('status').disabled = true;
  $('status').querySelector('b').textContent = '同期中';
  $('info').textContent = 'NICTに問い合わせています…';
  const host = Math.floor(Math.random() * hosts.length);
  let best;
  for (let i=0; i<hosts.length; i++) {
    const result = await sample(hosts[(host+i)%hosts.length]);
    if (result && (!best || result.rtt < best.rtt)) best = result;
    if (best && (best.rtt < 150 || i > 0)) break;
  }
  offset = best?.correction ?? 0;
  $('status').classList.toggle('synced', !!best);
  $('status').querySelector('b').textContent = best ? '同期済み' : '端末時刻';
  $('info').textContent = best
    ? 'NICTと同期しました（' + new Date(Date.now()+offset).toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo'}) + '）\n端末との差 ' + (offset>0?'+':'') + offset + ' ms　往復 ' + best.rtt + ' ms'
    : 'NICTと同期できないため、端末の時刻を日本時間で表示しています。';
  $('sync').disabled = $('status').disabled = false;
  render();
  retry = setTimeout(sync, best ? 900000 : 120000);
}
$('sync').onclick = sync;
window.addEventListener('online', sync);

function openPanel(help = false) {
  $('title').textContent = help ? '全画面で使うには' : '時計の設定';
  $('options').hidden = help;
  $('help').hidden = !help;
  $('panel').showModal();
}
$('settings').onclick = $('status').onclick = () => openPanel();
$('panel').onclick = e => {
  const rect = $('panel').getBoundingClientRect();
  if (e.target === $('panel') && (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)) $('panel').close();
};
const root = document.documentElement;
function fullscreenStatus() {
  const active = document.fullscreenElement || document.webkitFullscreenElement;
  $('expand').setAttribute('aria-label', active ? '全画面を終了' : '全画面表示');
  $('expand').querySelector('path').setAttribute('d',active ?
    'M4 9h5V4m6 0v5h5m0 6h-5v5M9 20v-5H4' : 'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5');
}
document.addEventListener('fullscreenchange', fullscreenStatus);
document.addEventListener('webkitfullscreenchange', fullscreenStatus);
$('expand').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
    else if (document.fullscreenEnabled) await root.requestFullscreen();
    else if (document.webkitFullscreenEnabled) root.webkitRequestFullscreen();
    else openPanel(true);
  } catch { openPanel(true); }
};

let lock;
async function wake() {
  $('wakeInfo').textContent = '';
  if (!$('awake').checked) return lock?.release();
  if (document.hidden || (lock && !lock.released)) return;
  try {
    lock = await navigator.wakeLock.request('screen');
    if (!$('awake').checked) await lock.release();
  } catch {
    $('wakeInfo').textContent = 'この環境では自動ロックを防止できません。';
  }
}
function layout() {
  const show = $('seconds').checked;
  document.body.classList.toggle('noSeconds', !show);
  // Hide the second colon and digits instead of clipping their shadows.
  $('digits').setAttribute('viewBox',show ? '0 0 896 206' : '0 0 582 206');
  for (const node of [slots[4].group, slots[5].group, colons[1]]) {
    node.style.display = show ? '' : 'none';
  }
  scene?.setMotion($('motion').checked);
  measure();
  render();
}
function measure() {
  const rect = node => {
    const {x, y, width, height} = node.getBoundingClientRect();
    return {x, y, width, height};
  };
  const show = $('seconds').checked;
  scene?.resize({
    digits: rect($('time')), box: show ? 896 : 582,
    text: [document.querySelector('.calendar'), show ? $('ticks') : document.querySelector('.zone'), document.querySelector('.zone')].map(rect),
  });
}
new ResizeObserver(measure).observe($('space'));
new ResizeObserver(measure).observe($('time'));
document.fonts?.ready.then(measure);
$('day').onclick = () => { $('panel').close(); playDay(); };
$('motion').checked = !matchMedia('(prefers-reduced-motion: reduce)').matches;
for (const input of document.querySelectorAll('input')) {
  try {
    const value = localStorage.getItem(input.id);
    if (value !== null) input.checked = value === 'true';
  } catch {}
  input.onchange = () => {
    try { localStorage.setItem(input.id, input.checked); } catch {}
    layout();
    wake();
  };
}
document.addEventListener('visibilitychange', () => {
  render();
  if (document.hidden) scene?.stop();
  else {
    scene?.start();
    wake();
    if (performance.now() - lastAttempt > 60000) sync();
  }
});
layout();
wake();
sync();

// The clock is already running by now. The 3D scene takes over once it is ready, or never.
if (!new URLSearchParams(location.search).has('flat')) {
  import('./scene.js').then(({createScene}) => createScene($('view'))).then(ready => {
    scene = ready;
    painted = -Infinity;
    layout();
    if (!document.hidden) scene.start();
    requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('gl')));
    window.orbit = scene; // for tests and stills
  }).catch(error => console.warn('3D表示を使えないため、平面表示で続けます。', error));
}
