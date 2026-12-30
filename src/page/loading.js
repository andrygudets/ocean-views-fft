/* A cover with a bar: at the start of the page and at every change of the scene, until the first frames are drawn.
   The start. The ocean is made by steps (createOceanSteps, build.py), and between them the loader of the page (LOADER, build.py)
   lets the browser draw the bar. Without the loader, in a page with plain scripts, ready() makes all the steps at once.
   loading.work = stepsOf(generator, count) — what the loader goes through after the script that has set it; the next script takes the result by loading.work.ready().
   Another scene. loading.change(make, then, from) — make: a generator of what the scene needs, each step yields how much is ready, 0…1; then() puts the scene on; from — where the bar stands already, 0 — at its beginning. The frame loop (main.js) asks wait() before every frame: while it is true,
   no frame is drawn and the time of the world stands */
function stepsOf(gen, count){
  const w = { done: false, value: undefined, n: 0, get share(){ return Math.min(w.n / count, 1); },
              step(){ const r = gen.next(); w.n++; if (r.done){ w.done = true; w.value = r.value; } },
              ready(){ while (!w.done) w.step(); return w.value; } };
  return w;
}
const loading = {
  work: null, frames: 0, up: true, next: null,   /* up — the cover is there; next — { make, then, seen } of a change that goes on */
  box: document.getElementById('load'), bar: document.getElementById('loadBar'), text: document.getElementById('loadText'),
  /* share — how much is ready, 0…1; key — what goes on, from the dictionary (i18n.js) */
  show(share, key){
    this.bar.style.transform = `scaleX(${share})`;
    this.box.setAttribute('aria-valuenow', Math.round(100 * share));
    if (key && this.text.dataset.i18n !== key){ this.text.dataset.i18n = key; this.text.textContent = L(...I18N[key]); }
  },
  change(make, then, from = 0){   /* one that has not come to its end is dropped */
    this.next = { make, then, from, seen: false }; this.up = true;
    this.box.hidden = false; this.box.classList.remove('gone');
    this.show(from, 'loadScene');
  },
  wait(){
    const n = this.next;
    if (!n) return false;
    if (!n.seen) return n.seen = true;   /* the browser draws the cover first */
    const r = n.make.next(), END = Math.max(0.9, n.from + 0.05);
    if (!r.done){ this.show(n.from + (END - n.from) * r.value); return true; }
    this.next = null; this.frames = 0;
    n.then();
    this.show(END, 'loadFrame');
    return true;
  },
  /* After every frame: the first one builds the pipelines of the graphics card, so the cover goes with the third, or later, when what stands in the scene is ready. It does not wait for that longer than 240 frames */
  frame(ready){
    if (!this.up || ++this.frames < 3 || (!ready && this.frames < 240)) return;
    this.up = false;
    this.box.classList.add('gone');
    setTimeout(() => { if (!this.up) this.box.hidden = true; }, 600);
  },
};
window.loading = loading;   /* for the loader of the page */
loading.show(0.1, 'loadOcean');
