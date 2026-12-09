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
  const style = document.createElement('style');
  style.textContent = ':host{display:inline-flex;min-width:0;max-width:100%;vertical-align:middle}:host([hidden]){display:none}md-outlined-select{width:100%;min-width:0;max-width:100%}';
  root.append(style,this.field);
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
  const config = {subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['label','value','selected','disabled','hidden']};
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
   item.displayText = option.label;
   item.disabled = option.disabled || !!group?.disabled;
   item.selected = option.selected;
   const name = document.createElement('span');
   name.slot = 'headline'; name.textContent = option.label;
   item.append(name); items.append(item);
  }
  this.field.replaceChildren(items,this.chevron);
  this.field.displayText = this.selectedOptions[0]?.label || '';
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
// Modified by AI on 2026-12-10 01:25:59
