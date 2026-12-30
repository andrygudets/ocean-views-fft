/* The lines of the objects of a scene in the panel, in the group of the floor: for every object a checkbox with the title the scene gives it or, if it gives none, that of its module, under it the
   lines the object has of its own (rows, common/objects/stage.js).
   The id of the element is that of the object, buoy, or of the object and the line, buoy.reach. They are seen only while the object may stand there: its scene is chosen and what its module needs is there.
   Choosing a scene switches every object of it on and returns its lines to the params of the scene. The lines live as long as their object does (common/objects/stage.js).
   The group is hidden while neither they nor its own lines are seen (showGroups, page/controls.js).
   stage — a SeaStage, modules — OBJECT_MODULES. choose(list) — another scene is chosen, with these objects; update() — once a frame, after the update of the stage */
function objectsPanel(stage, modules){
  const place = document.getElementById('bottom').closest('.group'), made = new Map();   /* object of the stage → its lines */
  let laid = null, count = 0, changed = false;   /* laid — the objects the lines were last laid for; changed — a line has come or gone since the last update */

  /* One line, not seen yet. spec — as in the rows of an object; start — its value when the scene is chosen; show(on) — once a frame: on — the object may stand there now; drop() — it is not needed any more */
  function line(id, spec, start){
    const row = document.createElement('div'), label = document.createElement('label'), box = document.createElement('input'), text = document.createElement('span'), key = 'object ' + count++, range = spec.type === 'range', { names } = spec;
    const call = (title, tip) => { I18N[key] = title; I18N[key + ' tip'] = tip; };
    call(spec.title, spec.tip);
    if (names) names.forEach((name, i) => { I18N[`${key} ${i}`] = name; });
    row.className = names ? 'row named' : 'row'; row.style.display = 'none'; text.className = 'val';
    label.htmlFor = box.id = id; label.dataset.i18n = key; label.dataset.i18nTitle = key + ' tip';
    box.type = spec.type;
    row.append(label, box);
    if (range){ Object.assign(box, { min: spec.min, max: spec.max, step: spec.step }); row.append(text); }
    let was;   /* the value the line shows */
    box.addEventListener('input', () => {
      spec.set(range ? +box.value : box.checked);
      was = undefined;
      still.view = 'changed';   /* on pause the frame is drawn anew (page/main.js) */
    });
    return { row, call, reset: () => spec.set(start), drop(){
      row.remove();
      for (const k of [key, key + ' tip', ...(names || []).map((_, i) => `${key} ${i}`)]) delete I18N[k];
    }, show(on){
      const v = spec.get(), display = on && spec.shown() ? '' : 'none';
      if (row.style.display !== display){ row.style.display = display; changed = true; }
      if (v === was) return;
      was = v;
      if (!range){ box.checked = v; return; }
      box.value = v;
      if (names){
        const i = Math.round((v - spec.min) / spec.step);
        text.dataset.i18n = `${key} ${i}`; text.textContent = L(...names[i]);
      } else text.textContent = String(+v.toFixed(2));
    } };
  }
  function linesOf(item){
    if (item.panel === false) return [];
    if (!made.has(item)){
      const { title, tip } = modules[item.module];
      made.set(item, [line(item.id, { type: 'checkbox', title, tip, get: () => item.on, set(v){ item.on = v; }, shown: () => true }, true),
                      ...item.object.rows.map(r => line(item.id + '.' + r.key, r, r.get()))]);
    }
    return made.get(item);
  }
  /* The lines of the objects of the scene at the end of the group, in its order. Those of an object that has left the scene go with the next update, but one of the same id takes the place of its namesake at once: an id
     stands in a page once */
  function lay(){
    laid = stage.items; changed = true;
    for (const [item, lines] of made) if (laid.some(q => q !== item && q.id === item.id)) for (const l of lines) l.row.remove();
    for (const item of laid){
      const lines = linesOf(item);
      if (!lines.length) continue;   /* it has none (panel, src/scenes/scene.schema.json) */
      const [title, tip] = ['title', 'tip'].map(k => item[k] ? [item[k].en, item[k].ru] : modules[item.module][k]);
      lines[0].call(title, tip);   /* the same object may have another title in another scene */
      place.append(...lines.map(l => l.row));
    }
    applyLang();
  }

  return {
    choose(list){
      stage.set(list);
      lay();
      for (const item of laid) for (const l of linesOf(item)) l.reset();
    },
    update(){
      if (stage.items !== laid) lay();
      for (const [item, lines] of made){
        if (laid.includes(item)){ for (const l of lines) l.show(item.may); continue; }
        for (const l of lines) l.drop();   /* the stage has just freed the object */
        made.delete(item); changed = true;
      }
      if (changed){ changed = false; showGroups(); }
    },
  };
}
