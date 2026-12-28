// Material's selected property doesn't reflect to an attribute. Observe its Lit
// lifecycle so keyboard, direct property writes and dynamically built sets agree.
const pendingTracks = new Set();
const activeSegments = new WeakMap();
function alignTrack(group) {
 if (!group?.isConnected || !group.classList.contains('material-sliding')) return;
 const active = [...group.children].find(button => button.selected && button.offsetWidth);
 const previous = activeSegments.get(group);
 if (!active) {
  group.removeAttribute('data-slide');
  activeSegments.delete(group);
  group.style.removeProperty('--segment-width');
  return;
 }
 activeSegments.set(group,active);
 // offsetLeft stays relative to the track even while it scrolls or its dialog scales.
 const left = active.offsetLeft, right = left + active.offsetWidth;
 if (group.scrollWidth > group.clientWidth) {
  if (left < group.scrollLeft + 4) group.scrollLeft = left - 4;
  else if (right > group.scrollLeft + group.clientWidth - 4) group.scrollLeft = right - group.clientWidth + 4;
 }
 const x = left+'px', width = active.offsetWidth+'px';
 if (group.style.getPropertyValue('--segment-x') === x && group.style.getPropertyValue('--segment-width') === width) return;
 group.toggleAttribute('data-slide', previous?.parentElement === group && previous !== active);
 group.style.setProperty('--segment-x',x);
 group.style.setProperty('--segment-width',width);
}
function queueTrack(group) {
 if (!group) return;
 if (!pendingTracks.size) requestAnimationFrame(() => {
  pendingTracks.forEach(alignTrack);
  pendingTracks.clear();
 });
 pendingTracks.add(group);
}
const segmentSizes = new ResizeObserver(entries => {
 const groups = new Set(entries.map(({target}) => target.parentElement));
 groups.forEach(alignTrack);
});
customElements.get('md-outlined-segmented-button-set').addInitializer(host => {
 host.addController({hostUpdated:() => {
  host.classList.toggle('material-sliding',!host.multiselect);
  queueTrack(host);
 }});
});
customElements.get('md-outlined-segmented-button').addInitializer(host => {
 let group;
 host.addController({
  hostConnected:() => {
   group = host.parentElement;
   segmentSizes.observe(host);
   queueTrack(group);
  },
  hostUpdated:() => queueTrack(group),
  hostDisconnected:() => {
   segmentSizes.unobserve(host);
   queueTrack(group);
   group = null;
  }
 });
});

// The native option collection keeps synchronous value, index and optgroup semantics
// for editors that populate choices before mounting. Material owns the visible field and menu.
class MaterialOptions extends HTMLElement {
 static formAssociated = true;
 static observedAttributes = ['disabled', 'aria-label', 'title'];
 constructor() {
  super();
  this.internals = this.attachInternals();
  this.fallback = document.createElement('select');
  this.field = document.createElement('md-outlined-select');
  this.chevron = document.createElement('i');
  this.chevron.slot = 'trailing-icon';
  this.chevron.part.add('chevron');
  this.chevron.setAttribute('aria-hidden','true');
  const root = this.attachShadow({mode:'open',delegatesFocus:true});
  this.field.part.add('field');
  this.field.setAttribute('exportparts','menu');
  root.append(this.field);
  this.observer = new MutationObserver(() => this.refresh());
  for (const type of ['input','change']) this.field.addEventListener(type, event => {
   event.stopPropagation();
   this.model.value = this.field.value;
   this.internals.setFormValue(this.value);
   this.dispatchEvent(new Event(type,{bubbles:true,composed:true}));
  });
 }
 get model() { return this.firstElementChild || this.fallback }
 get options() { return this.model.options }
 get selectedOptions() { return this.model.selectedOptions }
 get selectedIndex() { return this.model.selectedIndex }
 set selectedIndex(index) { this.model.selectedIndex = index; this.syncValue() }
 get value() { return this.model.value }
 set value(value) { this.model.value = value; this.syncValue() }
 get disabled() { return this.hasAttribute('disabled') }
 set disabled(value) { this.toggleAttribute('disabled',!!value) }
 add(option,before) { this.model.add(option,before) }
 append(...options) { this.model.append(...options) }
 replaceChildren(...options) { this.model.replaceChildren(...options) }
 connectedCallback() {
  const config = {subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['label','value','selected','disabled','hidden','data-display']};
  this.observer.observe(this,config);
  this.observer.observe(this.fallback,config);
  this.refresh();
 }
 disconnectedCallback() { this.observer.disconnect() }
 attributeChangedCallback() { if(this.isConnected) this.syncField() }
 syncField() {
  const label = this.internals.labels?.[0];
  const name = this.getAttribute('aria-label') || (label && [...label.childNodes].filter(n=>n!==this).map(n=>n.textContent).join('').trim()) || this.title || '选择';
  this.field.setAttribute('aria-label',name);
  this.field.label=this.getAttribute('label') || '';
  this.field.disabled = this.disabled;
 }
 syncValue() {
  if(this.field.value !== this.value) this.field.value = this.value;
  this.internals.setFormValue(this.value);
 }
 refresh() {
  this.syncField();
  const items = document.createDocumentFragment();
  let lastGroup;
  for (const option of this.options) {
   const group = option.closest('optgroup');
   if(option.hidden || group?.hidden) continue;
   if(group && lastGroup !== group) {
    const heading = document.createElement('div');
    heading.textContent = group.label;
    heading.style.cssText = 'padding:8px 12px 4px;font-size:12px;color:var(--muted)';
    items.append(heading);
   }
   lastGroup = group;
   const item = document.createElement('md-select-option');
   item.value = option.value;
   item.displayText = option.dataset.display || option.label;
   item.disabled = option.disabled || !!group?.disabled;
   item.selected = option.selected;
   const name = document.createElement('span');
   name.slot = 'headline'; name.textContent = option.label;
   item.append(name); items.append(item);
  }
  this.field.replaceChildren(items,this.chevron);
  const selected=this.selectedOptions[0];
  this.field.displayText = selected?.dataset.display || selected?.label || '';
  this.syncValue();
 }
}
customElements.define('app-option-select', MaterialOptions);

// Keep the action label and existing status messages while an indeterminate request runs.
window.withNetworkProgress = async (button, operation) => {
 if (button.getAttribute('aria-busy') === 'true') return;
 const indicator = document.createElement('md-circular-progress');
 indicator.className = 'wave-progress';
 indicator.indeterminate = true;
 indicator.slot = 'icon';
 indicator.setAttribute('aria-hidden', 'true');
 button.setAttribute('aria-busy', 'true');
 button.prepend(indicator);
 try { return await operation(); }
 finally {
  indicator.remove();
  button.removeAttribute('aria-busy');
 }
};
// Modified by AI on 2026-12-28 15:40:02
