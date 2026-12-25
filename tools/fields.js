// fields.js — schema-driven form cards shared by the tools. One small field list describes a card;
// this draws it, writes sparse values back (blank = key removed) and reports edits.
//
// Classic script exposing window.FieldKit (jsdom suites inject this source, like
// condition-builder.js). A field is { key, label, type, … } where type is one of:
//   text · area · number · check · select {options} · ids {options?} · lines {toLine?, fromLine?}
//   vec3 · pair {placeholders} (two numbers, e.g. shortest and longest)
//   cond {builder} · group {fields} (nested sparse object) · list {fields, make, addLabel, title}
// `options` may be [[value,label],…] or a function returning that. `fields` may be a function of
// the current object, so a row can change shape with its own type.
(function () {
  'use strict';
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter((child) => child != null));
    return node;
  };
  const resolve = (value, arg) => (typeof value === 'function' ? value(arg) : value) ?? [];
  const isEmpty = (value) => value === undefined || value === null || value === '' || value === false
    || (Array.isArray(value) && !value.length);

  function injectStyle() {
    if (document.getElementById('fieldkit-style')) return;
    document.head.append(el('style', { id: 'fieldkit-style', textContent: `
      .fk-form{container-type:inline-size}
      .fk-row{display:grid;grid-template-columns:190px minmax(0,1fr);gap:10px;align-items:center;padding:4px 0}
      .fk-row>label{font-size:13px}.fk-row textarea,.fk-row input:not([type=checkbox]),.fk-row select{width:100%;box-sizing:border-box}
      .fk-row textarea{background:#10182a;border:1px solid #2c3a58;color:#dfe6f2;border-radius:6px;padding:6px 8px;font:13px system-ui}
      .fk-hint{color:#8fa3c8;font-size:12px;margin:2px 0 8px}.fk-vec{display:flex;gap:6px}
      .fk-box{border:1px solid #2c3a58;border-radius:10px;padding:10px;margin:8px 0;background:#10182a}
      .fk-head{display:flex;gap:6px;align-items:center;margin-bottom:6px;font-size:12px;color:#93a3c0;text-transform:uppercase}
      .fk-head span{flex:1}.fk-head button{padding:3px 9px;font-size:11px}
      @container(max-width:420px){.fk-row{grid-template-columns:minmax(0,1fr);gap:3px;padding:5px 0}.fk-row input[type=checkbox]{justify-self:start}}` }));
  }

  /**
   * @param obj     object edited in place
   * @param fields  field list, or a function of obj
   * @param hooks   { onChange(), onStructural(), path } — structural = the card must be redrawn
   */
  function form(obj, fields, hooks) {
    injectStyle();
    const root = el('div', { className: 'fk-form' });
    for (const field of resolve(fields, obj)) root.append(row(obj, field, hooks));
    return root;
  }

  function row(obj, field, hooks) {
    const path = `${hooks.path ? hooks.path + '.' : ''}${field.key}`;
    const write = (value) => {
      if (isEmpty(value) && !field.keep) delete obj[field.key]; else obj[field.key] = value;
      hooks.onChange();
      if (field.structural) hooks.onStructural();
    };
    if (field.type === 'group') return group(obj, field, hooks, path);
    if (field.type === 'list') return list(obj, field, hooks, path);
    if (field.type === 'cond') return cond(obj, field, hooks, path);

    let input;
    const value = obj[field.key];
    if (field.type === 'check') {
      input = el('input', { type: 'checkbox', checked: value === true });
      input.addEventListener('change', () => write(input.checked));
    } else if (field.type === 'number') {
      input = el('input', { type: 'number', step: 'any', value: value ?? '' });
      input.addEventListener('input', () => write(input.value === '' ? undefined : Number(input.value)));
    } else if (field.type === 'select') {
      const options = resolve(field.options, obj);
      input = el('select');
      if (field.blank !== undefined) input.append(el('option', { value: '', textContent: field.blank }));
      for (const [id, label] of options) input.append(el('option', { value: id, textContent: label }));
      // Keep an authored id that no longer resolves visible instead of silently dropping it.
      if (value && !options.some(([id]) => id === value)) input.append(el('option', { value, textContent: `${value} (unknown)` }));
      input.value = value ?? '';
      input.addEventListener('change', () => write(input.value));
    } else if (field.type === 'vec3' || field.type === 'pair') {
      const names = field.type === 'pair' ? field.placeholders ?? ['from', 'to'] : ['x', 'y', 'z'];
      input = el('div', { className: 'fk-vec' });
      names.forEach((name, axis) => {
        const part = el('input', { type: 'number', step: 'any', value: value?.[axis] ?? '', placeholder: name, title: name });
        part.dataset.path = `${path}.${axis}`;
        part.addEventListener('input', () => {
          const next = [...(obj[field.key] ?? names.map(() => 0))]; next[axis] = Number(part.value) || 0;
          write(next.some(Boolean) ? next : undefined);
        });
        input.append(part);
      });
    } else if (field.type === 'ids' || field.type === 'lines') {
      const lines = field.type === 'lines';
      input = lines ? el('textarea', { rows: field.rows ?? 6, value: (value ?? []).map(field.toLine ?? String).join('\n') }) : el('input', { type: 'text', value: (value ?? []).join(', ') });
      input.placeholder = field.placeholder ?? (lines ? 'one per line' : 'ids, comma-separated');
      if (field.options) {
        const id = `fk-${path.replace(/\W/g, '-')}`;
        input.setAttribute('list', id);
        input.title = resolve(field.options, obj).map(([option]) => option).join(', ');
      }
      input.addEventListener('input', () => {
        const parts = input.value.split(lines ? '\n' : ',').map((part) => part.trim()).filter(Boolean);
        write(lines && field.fromLine ? parts.map(field.fromLine).filter((part) => part != null) : parts);
      });
    } else {
      input = field.type === 'area' ? el('textarea', { rows: field.rows ?? 3, value: value ?? '' }) : el('input', { type: 'text', value: value ?? '' });
      input.placeholder = field.placeholder ?? '';
      input.addEventListener('input', () => write(input.value));
      if (field.normalize) input.addEventListener('blur', () => {
        const clean = field.normalize(input.value);
        if (clean !== input.value) { input.value = clean; write(clean); }
      });
    }
    if (!input.dataset.path) input.dataset.path = path;
    const line = el('div', { className: 'fk-row' }, el('label', { textContent: field.label ?? field.key }), input);
    return field.hint ? el('div', {}, line, el('div', { className: 'fk-hint', textContent: field.hint })) : line;
  }

  const button = (text, action, onClick, className = 'mini') => {
    const node = el('button', { type: 'button', textContent: text, className });
    node.dataset.action = action; node.addEventListener('click', onClick); return node;
  };

  function group(obj, field, hooks, path) {
    const box = el('div', { className: 'fk-box' });
    const head = el('div', { className: 'fk-head' }, el('span', { textContent: field.label }));
    box.append(head);
    if (field.hint) box.append(el('div', { className: 'fk-hint', textContent: field.hint }));
    if (!obj[field.key]) {
      head.append(button(field.addLabel ?? '+ Add', `add:${path}`, () => { obj[field.key] = field.make?.() ?? {}; hooks.onChange(); hooks.onStructural(); }));
      return box;
    }
    head.append(button('Remove', `remove:${path}`, () => { delete obj[field.key]; hooks.onChange(); hooks.onStructural(); }, 'danger mini'));
    box.append(form(obj[field.key], field.fields, { ...hooks, path }));
    return box;
  }

  function list(obj, field, hooks, path) {
    const items = obj[field.key] ?? [];
    const changed = () => { if (!obj[field.key]?.length && !field.keep) delete obj[field.key]; hooks.onChange(); hooks.onStructural(); };
    const root = el('div');
    if (field.label) root.append(el('div', { className: 'fk-head' }, el('span', { textContent: field.label })));
    if (field.hint) root.append(el('div', { className: 'fk-hint', textContent: field.hint }));
    items.forEach((item, index) => {
      const box = el('div', { className: 'fk-box' });
      box.dataset.row = `${path}.${index}`;
      const swap = (other) => { [items[index], items[other]] = [items[other], items[index]]; changed(); };
      const up = button('↑', `up:${path}.${index}`, () => swap(index - 1)); up.disabled = index === 0;
      const down = button('↓', `down:${path}.${index}`, () => swap(index + 1)); down.disabled = index === items.length - 1;
      box.append(el('div', { className: 'fk-head' }, el('span', { textContent: field.title?.(item, index) ?? `#${index + 1}` }), up, down,
        button('✕', `remove:${path}.${index}`, () => { items.splice(index, 1); changed(); }, 'danger mini')));
      box.append(form(item, field.fields, { ...hooks, path: `${path}.${index}` }));
      root.append(box);
    });
    root.append(button(field.addLabel ?? '+ Add', `add:${path}`, () => { (obj[field.key] ??= []).push(field.make?.() ?? {}); changed(); }));
    return root;
  }

  function cond(obj, field, hooks, path) {
    const box = el('div', { className: 'fk-box' });
    const head = el('div', { className: 'fk-head' }, el('span', { textContent: field.label ?? 'Conditions' }));
    box.append(head);
    if (field.hint) box.append(el('div', { className: 'fk-hint', textContent: field.hint }));
    if (!obj[field.key]) {
      head.append(button('+ Add condition', `add:${path}`, () => { obj[field.key] = { all: [] }; hooks.onChange(); hooks.onStructural(); }));
      return box;
    }
    if (!field.required) head.append(button('Remove', `remove:${path}`, () => { delete obj[field.key]; hooks.onChange(); hooks.onStructural(); }, 'danger mini'));
    const holder = el('div'); holder.dataset.condRoot = path;
    holder.append(field.builder().render(obj[field.key], path));
    box.append(holder);
    return box;
  }

  window.FieldKit = { form };
})();
