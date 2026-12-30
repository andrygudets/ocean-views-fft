/* What the eye notices, one rule for what of the floor is seen (scene/nodes.wgsl) and for the objects of a host (scene/objsee.frag): a difference of 1 % of the luminance that changes the screen by 2/255, or another tint — 8 % of
   one colour and 2/255 of it on the screen. leastOver, stepOver and tintOver of common/scene/sight.js are copies: change them together. Needs common/tone.wgsl */
const SEE_MIN: f32 = 0.01; const SEE_TINT: f32 = 0.08; const SEE_STEP: f32 = 2.0 / 255.0;   /* shares of the luminance and of a colour; the colour of the screen (SIGHT_LEAST, SIGHT_TINT, LAMP_SEEN in js/scene) */
const LUMA: vec3f = vec3f(0.2126, 0.7152, 0.0722);
fn stepOver(L: f32) -> f32 { let d = SEE_MIN * max(L, 1e-7); return d * SEE_STEP / max(toneCurve(vec3f(L + d)).r - toneCurve(vec3f(L)).r, 1e-9); }   /* what changes the screen by 2/255 over the brightness L */
fn leastOver(L: f32) -> f32 { return max(SEE_MIN * L, stepOver(L)); }    /* the least that is noticed over the luminance L */
fn tintOver(L: f32) -> f32 { return max(SEE_TINT * L, stepOver(L)); }    /* the least change of one colour, L of it, that is noticed as another tint */
/* The path of the sun or the moon hides what is under the water where it is dense. While a pixel, px metres of the water, is small against the ripples, 1.5–40 cm, they break the path into single sparkles, and one sees between them; as
   the pixel grows to the longest ones, the sparkles merge into an even light: 0 — sparkles, 1 — even light */
fn pathDense(px: f32) -> f32 { return smoothstep(0.05, 0.4, px); }
