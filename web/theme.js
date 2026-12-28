'use strict';
// Generate Material 3 color roles before the first paint.
(() => {
const KEY = 'flute.accent', MODE_KEY = 'flute.appearance', VARIANT_KEY = 'flute.themeVariant', PHOTO_KEY = 'flute.themeExtracted';
const MODES = ['system', 'light', 'dark'];
const media = window.matchMedia?.('(prefers-color-scheme: dark)');
let nativeSystem = null;
const getMode = () => { try { const v = localStorage.getItem(MODE_KEY); return MODES.includes(v) ? v : 'system'; } catch { return 'system'; } };
const resolved = () => getMode() === 'system' ? (nativeSystem || (media?.matches ? 'dark' : 'light')) : getMode();
const DEFAULT = '#4F46E5', DEFAULT_VARIANT = 'tonal';
const PRESETS = [
  ['#4F46E5', '靛紫'], ['#7C3AED', '鸢尾'], ['#2563EB', '湖蓝'], ['#0284C7', '天青'],
  ['#0D9488', '青绿'], ['#059669', '松石'], ['#16A34A', '竹绿'], ['#65A30D', '苔绿'],
  ['#CA8A04', '秋杏'], ['#D97706', '琥珀'], ['#EA580C', '橘暖'], ['#DC2626', '丹砂'],
  ['#E11D48', '朱红'], ['#DB2777', '海棠'], ['#8B5E3C', '檀木'], ['#27272A', '墨黑']
];
const VARIANTS = [['tonal', '柔和'], ['expressive', '撞色'], ['vibrant', '鲜明'], ['fruitsalad', '果味'], ['fidelity', '忠实']];
const VARIANT_IDS = VARIANTS.map(([id]) => id);
const valid = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const {
  argbFromHex, hexFromArgb, Hct,
  SchemeTonalSpot, SchemeExpressive, SchemeVibrant, SchemeFruitSalad, SchemeFidelity, SchemeMonochrome,
  QuantizerCelebi, Score
} = MaterialColors;
const SCHEMES = {
  tonal: SchemeTonalSpot,
  expressive: SchemeExpressive || SchemeTonalSpot,
  vibrant: SchemeVibrant || SchemeTonalSpot,
  fruitsalad: SchemeFruitSalad || SchemeTonalSpot,
  fidelity: SchemeFidelity || SchemeTonalSpot
};
const ROLES = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'primaryFixedDim', 'onPrimaryFixedVariant',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'tertiary', 'onTertiary', 'tertiaryContainer', 'onTertiaryContainer',
  'surface', 'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer',
  'surfaceContainerHigh', 'surfaceContainerHighest', 'onSurface', 'onSurfaceVariant',
  'outline', 'outlineVariant', 'shadow', 'inverseSurface', 'inverseOnSurface', 'inversePrimary',
  'error', 'onError', 'errorContainer', 'onErrorContainer'
];
const ROLE_NAMES = ROLES.map(role => '--md-sys-color-' + role.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase()));
const getVariant = () => { try { const v = localStorage.getItem(VARIANT_KEY); return VARIANT_IDS.includes(v) ? v : DEFAULT_VARIANT; } catch { return DEFAULT_VARIANT; } };
function readExtracted() {
  try {
    const raw = JSON.parse(localStorage.getItem(PHOTO_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(item => valid(item?.hex) && (!item.variant || VARIANT_IDS.includes(item.variant)))
      .slice(0, 4).map(item => ({ hex: item.hex.toUpperCase(), variant: item.variant || '' }));
  } catch { return []; }
}
function saveExtracted(list) {
  try { if (list.length) localStorage.setItem(PHOTO_KEY, JSON.stringify(list)); else localStorage.removeItem(PHOTO_KEY); } catch {}
}
// Material 3 Blend.harmonize in HCT: rotate semantic hue up to 15° toward the theme seed.
function harmonizeHue(baseHue, seed) {
  if (seed.chroma < 5) return baseHue;
  const diff = ((seed.hue - baseHue + 540) % 360) - 180;
  return (baseHue + Math.sign(diff) * Math.min(Math.abs(diff) * 0.5, 15) + 360) % 360;
}
function tokens(accent, mode = 'light', variant = getVariant()) {
  const color = Hct.fromInt(argbFromHex(accent));
  const dark = mode === 'dark';
  const Scheme = color.chroma < 5 ? SchemeMonochrome : (SCHEMES[variant] || SchemeTonalSpot);
  const scheme = new Scheme(color, dark, 0);
  const out = Object.fromEntries(ROLES.map((role, index) => [ROLE_NAMES[index], hexFromArgb(scheme[role])]));
  const errHue = harmonizeHue(24, color), warnHue = harmonizeHue(62, color), okHue = harmonizeHue(146, color);
  out['--md-sys-color-error'] = hexFromArgb(Hct.from(errHue, dark ? 48 : 60, dark ? 82 : 40).toInt());
  out['--md-sys-color-error-container'] = hexFromArgb(Hct.from(errHue, dark ? 28 : 26, dark ? 20 : 93).toInt());
  out['--md-sys-color-on-error-container'] = hexFromArgb(Hct.from(errHue, dark ? 40 : 54, dark ? 88 : 30).toInt());
  out['--app-warn'] = hexFromArgb(Hct.from(warnHue, dark ? 44 : 54, dark ? 84 : 34).toInt());
  out['--app-warn-bg'] = hexFromArgb(Hct.from(warnHue, dark ? 24 : 30, dark ? 21 : 93).toInt());
  out['--app-ok'] = hexFromArgb(Hct.from(okHue, dark ? 42 : 48, dark ? 82 : 34).toInt());
  out['--app-ok-bg'] = hexFromArgb(Hct.from(okHue, dark ? 24 : 24, dark ? 21 : 93).toInt());
  return out;
}
function extractFromPixels(pixels) {
  if (!QuantizerCelebi || !Score || !pixels?.length) return [];
  const quantized = QuantizerCelebi.quantize(pixels, 128);
  const ranked = Score.score(quantized, { desired: 4, fallbackColorArgb: argbFromHex(DEFAULT), filter: true });
  const hexes = [...new Set(ranked.map(argb => hexFromArgb(argb).toUpperCase()))].slice(0, 4);
  if (hexes.length <= 1) {
    const seed = hexes[0] || DEFAULT;
    return ['tonal', 'expressive', 'vibrant', 'fruitsalad'].map(variant => ({ hex: seed, variant }));
  }
  return hexes.map(hex => ({ hex, variant: '' }));
}
async function extractFromImage(file) {
  if (!file) return [];
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法读取这张图片。'));
      el.src = url;
    });
    const max = 128, scale = Math.min(1, max / Math.max(1, img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data, pixels = [];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 125) continue;
      pixels.push(((data[i + 3] << 24) | (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) >>> 0);
    }
    return extractFromPixels(pixels);
  } finally { URL.revokeObjectURL(url); }
}
function partHighlight(index, mode = resolved(), accent = read()) {
  const seed = Hct.fromInt(argbFromHex(valid(accent) ? accent : DEFAULT));
  const anchor = seed.chroma < 5 ? 225 : seed.hue;
  const hue = (anchor + index * 137.508) % 360;
  const dark = mode === 'dark';
  return {
    surface: hexFromArgb(Hct.from(hue, dark ? 24 : 26, dark ? 26 : 92).toInt()),
    ink: hexFromArgb(Hct.from(hue, dark ? 24 : 32, dark ? 90 : 26).toInt()),
    dot: hexFromArgb(Hct.from(hue, dark ? 34 : 38, dark ? 74 : 50).toInt())
  };
}
function read() { try { const v = localStorage.getItem(KEY); return valid(v) ? v.toUpperCase() : DEFAULT; } catch { return DEFAULT; } }
function apply(accent, variant = getVariant()) {
const root = document.documentElement;
const scheme = resolved();
root.dataset.theme = scheme; root.dataset.appearance = getMode(); root.dataset.themeVariant = variant; root.style.colorScheme = scheme;
const colors = tokens(accent, scheme, variant);
for (const [role, value] of Object.entries(colors)) root.style.setProperty(role, value);
const meta = document.querySelector('meta[name="theme-color"]');
if (meta) meta.setAttribute('content', colors['--md-sys-color-surface']);
const icon = document.getElementById('appFavicon'), logo = `assets/logo-${scheme}.png`;
if (icon && icon.getAttribute('href') !== logo) icon.setAttribute('href', logo);
if (typeof Event === 'function') document.dispatchEvent?.(new Event('app-theme-change'));
syncNative();
}
// Native Android supplies the device scheme; WebView media queries can reflect its host theme instead.
function syncNative() { const p = window.Platform; if (p?.setTheme) Promise.resolve(p.ready).then(() => p.setTheme(resolved(), getMode())).catch(() => {}); }
function systemChanged(scheme) {
if (!['light', 'dark'].includes(scheme)) return;
nativeSystem = scheme;
if (getMode() === 'system') { apply(read()); render(); }
}
function refreshSystem() { const p = window.Platform; if (p?.systemTheme) Promise.resolve(p.ready).then(() => p.systemTheme()).then(systemChanged).catch(() => {}); }
function setMode(mode) {
if (!MODES.includes(mode)) return;
try { localStorage.setItem(MODE_KEY, mode); } catch {}
apply(read()); render();
}
function setVariant(variant) {
if (!VARIANT_IDS.includes(variant)) return;
try { localStorage.setItem(VARIANT_KEY, variant); } catch {}
apply(read(), variant); render();
}
function set(accent) {
if (!valid(accent)) return;
accent = accent.toUpperCase();
try { localStorage.setItem(KEY, accent); } catch {}
apply(accent); render();
}
function reset() {
try { localStorage.removeItem(KEY); localStorage.removeItem(VARIANT_KEY); localStorage.removeItem(PHOTO_KEY); } catch {}
apply(DEFAULT, DEFAULT_VARIANT); render();
}
function makeSwatch(hex, name, variant, selected, onPick) {
const scheme = resolved(), dark = scheme === 'dark', t = tokens(hex, scheme, variant);
const b = document.createElement('button');
b.type = 'button'; b.className = 'theme-swatch'; b.setAttribute('role', 'radio');
b.setAttribute('aria-checked', String(selected)); b.setAttribute('aria-label', name);
b.style.setProperty('--swatch', hex);
// Match Android 14/15 Material You swatch roles: bright containers in light mode, luminous accents + deep container in dark mode.
b.style.setProperty('--swatch-p', dark ? t['--md-sys-color-primary'] : t['--md-sys-color-primary-container']);
b.style.setProperty('--swatch-t', dark ? t['--md-sys-color-tertiary'] : t['--md-sys-color-tertiary-container']);
b.style.setProperty('--swatch-s', dark ? t['--md-sys-color-secondary-container'] : t['--md-sys-color-primary']);
b.style.setProperty('--swatch-badge', t['--md-sys-color-primary']);
b.style.setProperty('--swatch-on', t['--md-sys-color-on-primary']);
b.title = name;
b.innerHTML = '<span class="theme-swatch-check" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg></span>';
b.onclick = onPick;
return b;
}
function render() {
const mode = document.getElementById('themeMode');
if (mode) mode.value = getMode();
const state = document.getElementById('themeModeStatus');
if (state) state.textContent = getMode() === 'system' ? '当前跟随系统：' + (resolved() === 'dark' ? '深色' : '浅色') : '已选择' + (resolved() === 'dark' ? '深色' : '浅色') + '模式';
const current = read(), variant = getVariant();
const variantSet = document.getElementById('themeVariants');
if (variantSet) {
  for (const btn of variantSet.querySelectorAll('md-outlined-segmented-button')) {
    const on = btn.dataset.variant === variant;
    btn.setAttribute('aria-pressed', String(on)); btn.selected = on;
  }
}
const box = document.getElementById('themeSwatches');
if (!box) return;
box.replaceChildren(...PRESETS.map(([value, name]) => makeSwatch(value, name, variant, value === current, () => set(value))));
const photoRow = document.getElementById('themePhotoRow'), photoBox = document.getElementById('themePhotoSwatches');
if (photoRow && photoBox) {
  const extracted = readExtracted();
  photoRow.hidden = !extracted.length;
  if (extracted.length) {
    photoBox.replaceChildren(...extracted.map((item, i) => {
      const v = item.variant || variant;
      const vName = VARIANTS.find(([id]) => id === v)?.[1] || '';
      const label = item.variant ? `图片配色 ${i + 1} · ${vName}` : `图片配色 ${i + 1} · ${item.hex}`;
      const selected = item.hex === current && (!item.variant || item.variant === variant);
      return makeSwatch(item.hex, label, v, selected, () => {
        if (item.variant) { try { localStorage.setItem(VARIANT_KEY, item.variant); } catch {} }
        set(item.hex);
      });
    }));
  }
}
const picker = document.getElementById('themeCustom');
if (picker) picker.value = current.toLowerCase();
const label = document.getElementById('themeCurrent');
if (label) {
  const p = PRESETS.find(([v]) => v === current), vName = VARIANTS.find(([id]) => id === variant)?.[1] || '';
  label.textContent = `${p ? p[1] : '自定义'} · ${vName} · ${current}`;
}
}
apply(read());
document.addEventListener('DOMContentLoaded', () => {
render(); syncNative(); refreshSystem();
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSystem(); });
const mode = document.getElementById('themeMode');
if (mode) mode.addEventListener('change', () => setMode(mode.value));
const variantSet = document.getElementById('themeVariants');
if (variantSet) {
  for (const btn of variantSet.querySelectorAll('md-outlined-segmented-button')) {
    btn.addEventListener('click', () => setVariant(btn.dataset.variant));
  }
}
const picker = document.getElementById('themeCustom');
if (picker) picker.addEventListener('input', () => set(picker.value));
const photoBtn = document.getElementById('themeFromImage'), photoInput = document.getElementById('themeImageInput');
if (photoBtn && photoInput) {
  photoBtn.onclick = () => photoInput.click();
  photoInput.onchange = async () => {
    const file = photoInput.files?.[0]; photoInput.value = '';
    if (!file) return;
    photoBtn.disabled = true;
    try {
      const list = await extractFromImage(file);
      if (list.length) {
        saveExtracted(list);
        if (list[0].variant) { try { localStorage.setItem(VARIANT_KEY, list[0].variant); } catch {} }
        set(list[0].hex);
      }
    } catch (err) {
      window.AppDialogs?.notice?.(err?.message || '无法从这张图片提取配色', '取色失败');
    } finally { photoBtn.disabled = false; }
  };
}
const photoClear = document.getElementById('themePhotoClear');
if (photoClear) photoClear.onclick = () => { saveExtracted([]); render(); };
const back = document.getElementById('themeReset');
if (back) back.onclick = reset;
});
const mediaChanged = () => { if (getMode() === 'system') { apply(read()); render(); } };
if (media?.addEventListener) media.addEventListener('change', mediaChanged); else media?.addListener?.(mediaChanged);
window.addEventListener('storage', e => { if (!e.key || [KEY, MODE_KEY, VARIANT_KEY, PHOTO_KEY].includes(e.key)) { apply(read()); render(); } });
window.AppTheme = { DEFAULT, DEFAULT_VARIANT, PRESETS, VARIANTS, get: read, set, getVariant, setVariant, reset, tokens, partHighlight, extractFromPixels, extractFromImage, getMode, setMode, resolved, systemChanged };
})();
// Modified by AI on 2026-12-28 15:56:00
