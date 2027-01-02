/* May the surface of the water be in the frame? An estimate from above, on the processor: the waves stay within 1.5 of Hs of the mean level, an eye between them always sees it, and so does the boat. The ripples and the mesh of the surface are counted only then.
   What goes on by itself or is wanted elsewhere is not of this kind: the waves, the foam, the plumes */
function surfaceMaySee({ boat, eye, look }, th, hs){
  if (boat || Math.abs(eye[1]) < 2 * hs + 2) return true;
  const steep = Math.asin(Math.min(Math.max(look[1] / Math.hypot(...look), -1), 1)), wide = Math.atan(th * Math.hypot(1, room.w / room.h)) + 0.05;   /* the angle from the middle of the frame to its corner */
  return eye[1] > 0 ? steep - wide < 0 : steep + wide > 0;
}
/* May anything within R metres of this place in the world be in the frame? Also from above: the frame is taken as a cone through its corners, and the boat may stand higher or lower than the eye here by a wave */
function placeMaySee({ boat, eye, look }, th, hs, at, R){
  const d = at.map((v, k) => v - eye[k]), away = Math.hypot(...d), r = R + (boat ? 2 * hs + 1 : 0);
  if (away <= r) return true;
  const turn = Math.acos(Math.min(Math.max(d.reduce((s, v, k) => s + v * look[k], 0) / (away * Math.hypot(...look)), -1), 1));
  return turn - Math.asin(r / away) < Math.atan(th * Math.hypot(1, room.w / room.h)) + 0.05;
}
