/* The start of the page: a cover with a bar until the first frames are drawn. The ocean is made by steps (createOceanSteps, build.py), and between them the loader of the page (LOADER, build.py)
   lets the browser draw the bar. Without the loader, in a page with plain scripts, ready() makes all the steps at once.
   loading.work = stepsOf(generator, count) — what the loader goes through after the script that has set it; the next script takes the result by loading.work.ready() */
function stepsOf(gen, count){
  const w = { done: false, value: undefined, n: 0, get share(){ return Math.min(w.n / count, 1); },
              step(){ const r = gen.next(); w.n++; if (r.done){ w.done = true; w.value = r.value; } },
              ready(){ while (!w.done) w.step(); return w.value; } };
  return w;
}
const loading = {
  work: null, frames: 0, box: document.getElementById('load'), bar: document.getElementById('loadBar'), text: document.getElementById('loadText'),
  /* share — how much is ready, 0…1; key — what goes on, from the dictionary (i18n.js) */
  show(share, key){
    if (!this.box) return;
    this.bar.style.transform = `scaleX(${share})`;
    this.box.setAttribute('aria-valuenow', Math.round(100 * share));
    if (key && this.text.dataset.i18n !== key){ this.text.dataset.i18n = key; this.text.textContent = L(...I18N[key]); }
  },
  /* After every frame: the first one builds the pipelines of the graphics card and what stands in the scene, so the cover goes with the third */
  frame(){
    if (!this.box || ++this.frames < 3) return;
    const box = this.box;
    this.box = null;
    box.classList.add('gone');
    setTimeout(() => box.remove(), 600);
  },
};
window.loading = loading;   /* for the loader of the page */
loading.show(0.1, 'loadOcean');
