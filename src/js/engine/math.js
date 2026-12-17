/* Векторы, матрицы 4x4 (по столбцам) и smoothstep. */
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0]/l, a[1]/l, a[2]/l]; };
function perspective(fov, asp, n, f){
  const t = 1 / Math.tan(fov / 2), m = new Float32Array(16);
  /* глубина WebGPU в [0, 1], а не [-1, 1] */
  m[0] = t / asp; m[5] = t; m[10] = f / (n - f); m[11] = -1; m[14] = f * n / (n - f);
  return m;
}
function lookAt(eye, c, up){
  const z = norm(sub(eye, c)), x = norm(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0,
                           -dot(x,eye), -dot(y,eye), -dot(z,eye), 1]);
}
function mul(a, b){
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++){
    let s = 0; for (let k = 0; k < 4; k++) s += a[k*4 + r] * b[c*4 + k];
    o[c*4 + r] = s;
  }
  return o;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
