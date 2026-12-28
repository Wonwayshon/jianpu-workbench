'use strict';
// Generate Material 3 color roles before the first paint.
(() => {
const KEY = 'flute.accent', MODE_KEY = 'flute.appearance';
const MODES = ['system', 'light', 'dark'];
const media = window.matchMedia?.('(prefers-color-scheme: dark)');
let nativeSystem = null;
const getMode = () => { try { const v = localStorage.getItem(MODE_KEY); return MODES.includes(v) ? v : 'system'; } catch { return 'system'; } };
const resolved = () => getMode() === 'system' ? (nativeSystem || (media?.matches ? 'dark' : 'light')) : getMode();
const DEFAULT = '#4F46E5';
const PRESETS = [['#4F46E5', '靛紫'], ['#2563EB', '湖蓝'], ['#0D9488', '青绿'], ['#16A34A', '竹绿'], ['#E11D48', '朱红'], ['#EA580C', '橙'], ['#27272A', '墨黑']];
const valid = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const {argbFromHex, hexFromArgb, Hct, SchemeTonalSpot, SchemeMonochrome} = MaterialColors;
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
// Material 3 Blend.harmonize in HCT: rotate semantic hue up to 15° toward the theme seed.
function harmonizeHue(baseHue, seed) {
  if (seed.chroma < 5) return baseHue;
  const diff = ((seed.hue - baseHue + 540) % 360) - 180;
  return (baseHue + Math.sign(diff) * Math.min(Math.abs(diff) * 0.5, 15) + 360) % 360;
}
function tokens(accent, mode = 'light') {
  const color = Hct.fromInt(argbFromHex(accent));
  const dark = mode === 'dark';
  const Scheme = color.chroma < 5 ? SchemeMonochrome : SchemeTonalSpot;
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
function apply(accent) {
const root = document.documentElement;
const scheme = resolved();
root.dataset.theme = scheme; root.dataset.appearance = getMode(); root.style.colorScheme = scheme;
const colors = tokens(accent, scheme);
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
function set(accent) {
if (!valid(accent)) return;
accent = accent.toUpperCase();
try { localStorage.setItem(KEY, accent); } catch {}
apply(accent); render();
}
function reset() { try { localStorage.removeItem(KEY); } catch {} apply(DEFAULT); render(); }
function render() {
const mode = document.getElementById('themeMode');
if (mode) mode.value = getMode();
const state = document.getElementById('themeModeStatus');
if (state) state.textContent = getMode() === 'system' ? '当前跟随系统：' + (resolved() === 'dark' ? '深色' : '浅色') : '已选择' + (resolved() === 'dark' ? '深色' : '浅色') + '模式';
const box = document.getElementById('themeSwatches');
if (!box) return;
const current = read();
box.replaceChildren(...PRESETS.map(([value, name]) => {
const b = document.createElement('button');
b.type = 'button'; b.className = 'theme-swatch'; b.setAttribute('role', 'radio');
b.setAttribute('aria-checked', String(value === current)); b.setAttribute('aria-label', name);
b.style.setProperty('--swatch', value); b.title = name;
b.onclick = () => set(value);
return b;
}));
const picker = document.getElementById('themeCustom');
if (picker) picker.value = current.toLowerCase();
const label = document.getElementById('themeCurrent');
if (label) { const p = PRESETS.find(([v]) => v === current); label.textContent = p ? p[1] + ' · ' + current : '自定义 · ' + current; }
}
apply(read());
document.addEventListener('DOMContentLoaded', () => {
render(); syncNative(); refreshSystem();
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSystem(); });
const mode = document.getElementById('themeMode');
if (mode) mode.addEventListener('change', () => setMode(mode.value));
const picker = document.getElementById('themeCustom');
if (picker) picker.addEventListener('input', () => set(picker.value));
const back = document.getElementById('themeReset');
if (back) back.onclick = reset;
});
const mediaChanged = () => { if (getMode() === 'system') { apply(read()); render(); } };
if (media?.addEventListener) media.addEventListener('change', mediaChanged); else media?.addListener?.(mediaChanged);
window.addEventListener('storage', e => { if (!e.key || e.key === KEY || e.key === MODE_KEY) { apply(read()); render(); } });
window.AppTheme = { DEFAULT, PRESETS, get: read, set, reset, tokens, partHighlight, getMode, setMode, resolved, systemChanged };
})();
// Modified by AI on 2026-12-28 15:40:02
