'use strict';
const $ = id => document.getElementById(id);
const svg = (tag, attrs, parent) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  parent.append(node);
  return node;
};

// Bespoke tabular numerals. Each face occupies 116 × 180 units.
const outlines = [
  'M58 0Q116 0 116 57V123Q116 180 58 180T0 123V57Q0 0 58 0Z M58 32Q34 32 34 58V122Q34 148 58 148T82 122V58Q82 32 58 32Z',
  'M13 33L59 2H89V178H54V44L13 70Z',
  'M1 57Q1 0 59 0Q115 0 115 52Q115 82 85 105L34 146H115V178H1V149Q1 134 20 119L65 83Q81 70 81 54Q81 32 58 32Q35 32 35 57Z',
  'M2 51Q4 0 58 0Q113 0 113 48Q113 76 93 87Q116 97 116 129Q116 180 57 180Q1 180 0 127H34Q36 149 58 149Q82 149 82 126Q82 104 58 104H38V74H57Q79 74 79 52Q79 31 58 31Q37 31 35 51Z',
  'M59 2H96L34 112H71V73H104V112H118V143H104V178H71V143H0V114Z',
  'M6 2H109V34H37L35 71Q45 63 66 63Q116 63 116 120Q116 180 57 180Q4 180 0 130H34Q38 149 58 149Q82 149 82 121Q82 93 58 93Q42 93 34 105H2Z',
  'M114 49H80Q77 31 58 31Q34 31 34 60V76Q44 65 66 65Q116 65 116 121Q116 180 58 180Q0 180 0 121V60Q0 0 58 0Q110 0 114 49Z M58 95Q34 95 34 122Q34 149 58 149Q82 149 82 122Q82 95 58 95Z',
  'M1 2H115V32L54 178H16L78 34H1Z',
  'M58 0Q113 0 113 49Q113 76 94 88Q116 99 116 129Q116 180 58 180T0 129Q0 99 22 88Q3 76 3 49Q3 0 58 0Z M58 30Q36 30 36 52T58 74T80 52T58 30Z M58 104Q34 104 34 127T58 150T82 127T58 104Z',
];
outlines.push('M2 131H36Q39 149 58 149Q82 149 82 120V104Q72 115 50 115Q0 115 0 59Q0 0 58 0Q116 0 116 59V120Q116 180 58 180Q6 180 2 131Z M58 85Q82 85 82 58Q82 31 58 31Q34 31 34 58Q34 85 58 85Z');
const positions = [5, 136, 316, 447, 627, 758];
const slots = positions.map((x, i) => {
  const group = svg('g', {transform: 'translate(' + x + ' 3)', 'fill-rule':'evenodd', 'stroke-linejoin':'round'}, $('digits'));
  for (let depth = 9; depth >= 0; depth--) {
    const face = depth === 0;
    svg('path', {
      transform:'translate(0 ' + depth + ')',
      fill: face ? (i < 4 ? 'url(#metal)' : 'url(#ice)') : 'url(#edge)',
      stroke: face ? (i < 4 ? '#fff' : '#c4efff') : (depth === 1 ? '#a1c5f5' : 'url(#edge)'),
      'stroke-width': face ? 2 : 2.5
    }, group);
  }
  return group;
});
for (const cx of [284, 595]) {
  for (const cy of [58, 128]) {
    svg('circle',{cx, cy:cy+4,r:14,fill:'#2b5788'},$('digits'));
    svg('circle',{cx, cy,r:14,fill:'url(#ice)',stroke:'#c4efff','stroke-width':1.5},$('digits'));
  }
}
const ticks = Array.from({length:60}, () => $('ticks').appendChild(document.createElement('span')));
const pad = n => String(n).padStart(2, '0');
let offset = 0;
let timer;
function render() {
  clearTimeout(timer);
  const now = Date.now() + offset;
  const jst = new Date(now + 9 * 3600000);
  const sec = jst.getUTCSeconds();
  const showSeconds = $('seconds').checked;
  const fields = [jst.getUTCHours(), jst.getUTCMinutes()];
  if (showSeconds) fields.push(sec);
  const digits = fields.map(pad).join('');
  slots.forEach((group, i) => {
    const digit = digits[i];
    if (!digit || group.dataset.value === digit) return;
    group.dataset.value = digit;
    for (const path of group.children) path.setAttribute('d', outlines[digit]);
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
  $('digits').setAttribute('viewBox',show ? '0 0 880 196' : '0 0 569 196');
  for (const node of [...slots.slice(4), ...$('digits').querySelectorAll('circle[cx="595"]')]) {
    node.style.display = show ? '' : 'none';
  }
  document.body.classList.toggle('still', !$('motion').checked);
  render();
}
for (let i=0;i<60;i++) {
  const star = $('stars').appendChild(document.createElement('span'));
  star.style.cssText = 'left:'+Math.random()*100+'%;top:'+Math.random()*73+'%;animation-delay:-'+Math.random()*10+'s';
}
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
  if (!document.hidden) {
    wake();
    if (performance.now() - lastAttempt > 60000) sync();
  }
});
layout();
wake();
sync();
