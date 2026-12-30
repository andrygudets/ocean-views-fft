/* Map of the water in the frame, counted before the nodes and only when somebody reads it (webgl/scene/render.js): a texel stands where a node of the mesh would (common/fan.wgsl), so it covers what the camera
   sees and is finer near it. The real water of the place: patches of particles with the silt that the waves raise, plankton, foam and bubbles; by the same functions as the water itself */

var<private> oUpper: vec4f;        /* attenuation of the image, 1/m: the upper layer; w — share of the surface hidden by foam and bubbles */
var<private> oLower: vec4f;        /* the same near the floor; w — 0 */
var<private> oLight: vec4f;        /* attenuation of the light with depth, 1/m */
var<private> oBody: vec4f;         /* brightness of the water seen from above */
fn paint() {
  let q = floor(pixel.xy) / (sea.wmN - 1.0);
  let g = fanAt(q, fanRow(q.y));
  let r = fanRest(g, vec2f(g.across, g.along) / sea.wmN);
  let x = r.p;
  let fp = min(r.step, 0.3 * distance(x, cam.eyeXZ) + 1.0); let t = waterMass(x - sea.driftPos, fp);
  let f = textureSampleLevel(foamT, wrapS, x / sea.l1, log2(max(fp * sea.foamN / sea.l1, 1.0))).rg;
  var g1: f32; if (sea.plkQ.z > 0.5) { g1 = plkField(x, 1.0, fp); } else { g1 = 1.0; } var g2: f32; if (sea.plkQ.z > 0.5) { g2 = plkField(x, sea.low, fp); } else { g2 = 1.0; }
  /* over a map of heights the silt is that of the ground here; without the coral heads: a cell would hit one or miss it. The depth as in water.wgsl */
  if (sea.bottom > 0.5 && sea.floorMapH.w > 0.5) { gSilt = siltPlace(sea.floorDepth + sea.floorDrop + max(2.0 - floorGround(x + sea.org, fp).x, 0.0)); }
  gPlk = g2;
  oLower = vec4f(waterCt(t), 0.0);
  gPlk = g1;
  /* what a cloud of bubbles scatters back is about a fiftieth of all it scatters: 1 m of it hides the image by 4·b_b */
  oUpper = vec4f(waterCt(t), 1.0 - (1.0 - 0.9 * clamp(sea.foamAmt * f.r, 0.0, 1.0)) * exp(-4.0 * sea.bub.x * f.g));
  oLight = vec4f(sea.kdT, 0.0);   /* the mean of the frame, as the picture takes it (water.wgsl, underLit): by the plankton of the place the gaps between its clouds promised objects that are not seen */
  oBody = vec4f(waterLinf(vec3f(0.0, -1.0, 0.0), t), 0.0);
}
struct Out { @location(0) oUpper: vec4f, @location(1) oLower: vec4f, @location(2) oLight: vec4f, @location(3) oBody: vec4f }
@fragment fn fs(@builtin(position) at: vec4f) -> Out { pixel = at; paint(); return Out(oUpper, oLower, oLight, oBody); }
