var<private> vUV: vec2f;
var<private> frag: vec4f;
/* Stars of one lattice: the sphere is split into 6 cube faces of G × G cells (equal angles), a cell holds a star with probability occ at a
   random point not at the edge, so neighbours are not needed. The flux follows the counts of real stars, N(> F) ~ F^−1.25. The spot is
   not smaller than a pixel, so the stars do not flicker as the sky turns. q — direction in the equatorial frame */
fn starLayer(q: vec3f, G: f32, occ: f32, f0: f32, salt: u32, tw: f32) -> vec3f {
  let a = abs(q);
  let ax = select((select(2, 1, a.y >= a.z)), 0, (a.x >= a.y && a.x >= a.z));
  let m = q[ax]; let sg = select(1.0, -1.0, m < 0.0);
  let uv = vec2f(q[(ax + 1) % 3], q[(ax + 2) % 3]) / abs(m);
  let c = min(floor((atan(uv) * 0.63661977 + 0.5) * G), vec2f(G - 1.0));
  let face = u32(ax * 2 + (select(0, 1, m < 0.0))) + salt;
  let kx = (u32(c.x) + face * 512u) * HK1; let ky = (u32(c.y) + face * 1024u) * HK2;
  if (hashQ(kx + 5u * HK1, ky + 9u * HK2) > occ) { return vec3f(0.0); }
  let r = hash22Q(vec2u(kx, ky));
  let p = tan(((c + 0.2 + 0.6 * r) / G - 0.5) * 1.57079633);
  var s: vec3f;
  s[ax] = sg; s[(ax + 1) % 3] = p.x; s[(ax + 2) % 3] = p.y;
  s = normalize(s);
  let u = hashQ(kx + 71u * HK1, ky + 13u * HK2); let w = hashQ(kx + 23u * HK1, ky + 57u * HK2);
  var F = min(f0 * pow(max(u, 1e-4), -0.8), 3.0); let sig = max(0.9 * sea.pixAng, 0.0005) * (1.0 + 0.35 * smoothstep(0.2, 2.5, F));
  let e = q - s;
  let g = exp(-dot(e, e) / (sig * sig));
  F *= 1.0 + tw * sin(sea.time * (5.0 + 6.0 * w) + 40.0 * r.x);   /* twinkling, stronger near the horizon */
  return F * g * mix(vec3f(0.75, 0.86, 1.1), vec3f(1.15, 0.85, 0.6), w * w * w);
}
/* Stars and the Milky Way: a band along the galactic equator, wider and brighter toward the centre of the Galaxy, with dark dust along it */
fn starSky(d: vec3f) -> vec3f {
  let q = vec3f(dot(d, sea.eqX), dot(d, sea.eqY), dot(d, sea.eqZ));
  let sb = dot(q, vec3f(-0.8676, -0.1979, 0.4560)); let core = 0.5 + 0.5 * dot(q, vec3f(-0.0550, -0.8734, -0.4839));
  let wB = mix(0.11, 0.20, core * core); let band = exp(-sb * sb / (wB * wB)); let tw = 0.3 * (1.0 - smoothstep(0.0, 0.6, d.y));
  var col = starLayer(q, 48.0, 0.5, 0.012, 0u, tw) + starLayer(q, 130.0, 0.6, 0.005, 7u, tw) * (0.5 + 1.8 * band);
  if (band > 0.01){
    let x = q * 5.0 + 20.0;
    let n = 0.5 * mistNoise(x) + 0.27 * mistNoise(x * 2.1 + 3.0) + 0.15 * mistNoise(x * 4.4 + 7.0) + 0.08 * mistNoise(x * 9.0 + 11.0);
    let dn = 0.6 * mistNoise(x * 1.7 + 31.0) + 0.4 * mistNoise(x * 4.1 + 17.0); let rs = (sb + 0.015) / (0.35 * wB);
    let dust = 0.8 * exp(-rs * rs) * smoothstep(0.36, 0.62, dn);
    col += 0.034 * band * (0.22 + 0.78 * core * core) * (0.35 + 1.3 * n) * (1.0 - dust)
         * mix(vec3f(0.75, 0.87, 1.1), vec3f(1.1, 0.92, 0.76), core * core * core);
  }
  return col * sea.starK * smoothstep(0.0, 0.16, d.y);   /* thick air at the horizon */
}

fn paint() {
  let d = normalize(cam.fwd + cam.right * vUV.x + cam.up * vUV.y);
  /* With the lens in the surface the mesh of the water is cut by the near plane some millimetres beside the exact line of the water: a pixel right over the line may miss both, and the sky showed there as white dashes. It goes to the water too */
  let gap = cam.nearSurf > 0.5 && rayStartsUnder(normalize(cam.fwd + cam.right * vUV.x + cam.up * (vUV.y - sea.pxS.y)));
  if (gap || rayStartsUnder(d)){
    let line = cam.nearSurf > 0.5 && d.y > 0.0; underInit(select(1e4, 0.0, line));
    /* right at the line of the water a ray up is out of it at once and has gathered no light: a black line. There the water is shown as it is seen level, by the plankton at the eye */
    var b = d; if (line) { b = normalize(vec3f(d.x + 1e-4, min(d.y, 0.0), d.z)); }
    frag = vec4f(frameStep(toneNoise(underBody(b, cam.depth), (hash21(pixel.xy) - 0.5) / 255.0), pixel.xy), 1.0);
    return;
  }   /* the ray starts under water: the background is the water body */
  let dU = vec3f(d.x, max(d.y, 0.0), d.z);
  var c = skySun(dU, sea.sun);
  let cloud = cloudA(dU); let open = 1.0 - cloud;   /* what the clouds leave of the moon and the stars */
  var inM = 0.0;
  let eM = discOff(d, sea.moon, sea.moonQ.y);
  let MOON_R = sea.moonQ.x; let m2 = dot(eM, eM);
  if (sea.moonC.r > 0.0 && m2 < 4.0 * MOON_R * MOON_R){
    let m = vec2f(dot(eM, sea.moonAx), dot(eM, cross(sea.moon, sea.moonAx))) / MOON_R;
    let r = length(m); let z = sqrt(max(1.0 - r * r, 0.0));
    inM = 1.0 - smoothstep(-0.7, 0.7, (r - 1.0) * MOON_R / sea.pixAng);
    let lit = pow(max(m.x * sea.moonPh.x + z * sea.moonPh.y, 0.0), 0.5);
    let seas = smoothstep(0.42, 0.62, 0.65 * vnoise(m * 1.9 + vec2f(17.3, 5.1)) + 0.35 * vnoise(m * 4.3 + vec2f(3.7, 29.2)));
    c += open * inM * sea.moonC * lit * mix(1.0, 0.55, seas);
  }
  if (sea.starK > 0.0 && d.y > 0.0) { c += open * (1.0 - inM) * starSky(d); }
  c = addSun(c, d, sea.sun, sea.pixAng, cloud);
  if (sea.moonG.r > 0.0){
    /* glow of the moon; in thin clouds a corona: a pale patch with a brownish rim (diffraction on droplets) */
    let rim = sqrt(m2) - 0.045; let thin = 4.0 * cloud * open;
    c += (sea.moonG * glareAt(m2, MOON_R) * exp(-3.0 * cloud)
        + sea.moonG * thin * (0.5 * exp(-m2 / 0.0011) + vec3f(0.16, 0.09, 0.05) * exp(-rim * rim / 0.00012)));
  }
  if (sea.mist > 0.0){
    let tauM = 0.015 * sea.mist * 4.0 * exp(-max(cam.eye.y, 0.0) / 4.0) / max(d.y, 0.02);   /* haze at the horizon */
    c = mix(c, sea.mistC, 1.0 - exp(-tauM));
  }
  /* A downward ray that missed the water goes through the water body (the lens is partly under a wave): the water colour instead of the sky.
     A narrow band at the horizon stays sky: there the water mesh ends at the far radius. */
  if (d.y < -0.03) { c = mix(c, underBody(d, cam.depth), smoothstep(0.03, 0.08, -d.y)); }   /* above that the weight is 0 */
  /* ±half a level of noise: the dark night gradient takes few 8-bit levels and would show as bands */
  frag = vec4f(frameStep(toneNoise(c, (hash21(pixel.xy) - 0.5) / 255.0), pixel.xy), 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; vUV = at.xy * sea.pxS - 1.0; paint(); return frag; }
