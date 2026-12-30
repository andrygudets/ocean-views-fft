/* Cloud texture: fbm on the cloud plane in a ±3.6 window around the wind shift sea.cloudT (the shift is time × cloud
   speed, computed by JS). skySun (common/lighting.wgsl) samples it instead of three octaves of value noise in each
   call: when overcast that is four sky reflection samples, sky and foam light in every pixel. R8 over [0; 0.875]
   (the fbm range): sky error no more than 1 level (checked in numpy). Updated once per frame, only when cloudy. */

var<private> frag: vec4f;
fn paint() {
  let uv = (pixel.xy / sea.cloudN) * 7.2 - 3.6 + sea.cloudT;
  frag = vec4f(fbm(uv) / 0.875, 0.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; paint(); return frag; }
