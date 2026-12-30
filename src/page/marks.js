/* Marks of the places worth a visit, ocean.places (webgl/api.js): a yellow name in the air over each with the distance to it, so that it is seen where to fly. They lie over the picture and nothing hides them, neither the waves nor the horizon.
   A place outside the frame, or behind the camera, has its mark at the edge of the window, with an arrow to its side.
   A click on a name takes the camera there (page/flight.js).
   marks.update(places, view) — once a frame: places — [{ at: [x, z], title: [en, ru] }], [] — no marks; view — { eye, Fw, Up — the camera, the eye in the world, m; tan — tangent of half the vertical angle of view } */
const marks = {
  HIGH: 20, STEM: 34, LINE: 24, EDGE: [16, 58],   /* how high over the water the tip stands, m; from the tip to the name, the height of a name, how near the tip comes to the sides, to the top and the bottom of the window, pixels */
  box: document.getElementById('marks'), made: [],
  element(i){
    if (!this.made[i]){
      const e = document.createElement('div'), name = document.createElement('button'), stem = document.createElement('i'), tip = document.createElement('b');
      name.type = 'button'; name.addEventListener('click', () => { flight.to(this.made[i].at); name.blur(); });   /* the keys go on moving the camera */
      e.append(name, stem, tip); this.box.append(e);
      this.made[i] = { e, name, stem, tip, text: '' };
    }
    return this.made[i];
  },
  far(m){ return m < 1000 ? 10 * Math.round(m / 10) + L(' m', ' м') : (m / 1000).toFixed(1).replace('.', L('.', ',')) + L(' km', ' км'); },
  update(places, view){
    this.box.hidden = !places.length;
    if (!places.length) return;
    const { eye, Fw, tan } = view, W = this.box.clientWidth, H = this.box.clientHeight, k = 0.5 * H / tan, [ex, ey] = this.EDGE;
    const right = norm(cross(Fw, view.Up)), up = cross(right, Fw), laid = [];
    const all = places.map(({ at, title }) => { const d = [at[0] - eye[0], this.HIGH - eye[1], at[1] - eye[2]]; return { at, title, way: Math.hypot(d[0], d[2]), x: dot(d, right), y: dot(d, up), z: dot(d, Fw) }; }).sort((a, b) => a.way - b.way);
    all.forEach((q, i) => {
      const m = this.element(i); m.at = q.at;
      const text = L(...q.title) + ' · ' + this.far(q.way), hx = 0.5 * W - ex, hy = 0.5 * H - ey;
      let x = q.x * k / Math.max(q.z, 1e-3), y = q.y * k / Math.max(q.z, 1e-3);
      const out = q.z <= 0 || Math.abs(x) > hx || Math.abs(y) > hy;
      if (out){   /* to the edge, along the way to it from the middle of the window */
        const s = 1 / Math.max(Math.abs(q.x) / hx, Math.abs(q.y) / hy, 1e-6);
        x = q.x * s; y = q.y * s;
      }
      if (m.text !== text){ m.name.textContent = m.text = text; m.name.title = L('Fly there', 'Лететь туда'); m.wide = m.name.offsetWidth; }
      /* the names do not cover each other: the farther one goes up, at the top of the window down */
      const X = 0.5 * W + x, Y = 0.5 * H - y, half = 0.5 * m.wide, nx = Math.min(Math.max(X, half + 4), W - half - 4), first = Y - this.STEM;
      const free = v => laid.every(r => Math.abs(r.x - nx) > r.half + half + 4 || Math.abs(r.y - v) >= this.LINE);
      let ny = first;
      while (!free(ny) && ny > this.LINE) ny -= this.LINE;
      if (!free(ny)) for (ny = Y + this.STEM; !free(ny) && ny < H - this.LINE; ) ny += this.LINE;
      laid.push({ x: nx, y: ny, half });
      m.name.style.transform = `translate(${(nx - half).toFixed(1)}px, ${(ny - 0.5 * this.LINE).toFixed(1)}px)`;
      m.tip.style.transform = `translate(${X.toFixed(1)}px, ${Y.toFixed(1)}px) rotate(${out ? Math.atan2(-y, x).toFixed(3) : 1.5708}rad)`;
      const a = Math.min(ny, Y) + 0.5 * this.LINE, long = Math.max(Math.abs(ny - Y) - 0.5 * this.LINE - 10, 0);
      m.stem.style.display = out || !(long > 0) ? 'none' : '';
      m.stem.style.transform = `translate(${X.toFixed(1)}px, ${a.toFixed(1)}px)`; m.stem.style.height = long.toFixed(1) + 'px';
      m.e.hidden = false;
    });
    for (let i = all.length; i < this.made.length; i++) this.made[i].e.hidden = true;
  },
};
