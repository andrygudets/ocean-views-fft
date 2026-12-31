uniform vec3 uF, uR, uU, uCam;
uniform float uPixAng;                 /* angle of one pixel, rad */
uniform vec3 uMoon, uMoonAx, uMoonC;   /* direction to the moon; axis along its disc toward the sun; radiance (0 below the horizon) */
uniform vec2 uMoonPh;                  /* direction of the sunlight on the moon: along the axis and toward the viewer */
uniform float uStarK;                  /* stars: 0 — day … 1 — night without the moon */
uniform vec3 uEqX, uEqY, uEqZ;         /* equatorial frame in the world: the stars turn around the celestial pole (common/scene/celestial.js) */
in vec2 vUV;
out vec4 frag;
uniform vec3 uMoonG;                   /* glow around the moon */
uniform vec2 uMoonQ;                   /* radius of the moon disc, rad, and its height to width */

/* Stars of one lattice: the sphere is split into 6 cube faces of G × G cells (equal angles), a cell holds a star with probability occ at a
   random point not at the edge, so neighbours are not needed. The flux follows the counts of real stars, N(> F) ~ F^−1.25. The spot is
   not smaller than a pixel, so the stars do not flicker as the sky turns. q — direction in the equatorial frame */
vec3 starLayer(vec3 q, float G, float occ, float f0, uint salt, float tw){
  vec3 a = abs(q);
  int ax = (a.x >= a.y && a.x >= a.z) ? 0 : (a.y >= a.z ? 1 : 2);
  float m = q[ax], sg = m < 0.0 ? -1.0 : 1.0;
  vec2 uv = vec2(q[(ax + 1) % 3], q[(ax + 2) % 3]) / abs(m);
  vec2 c = min(floor((atan(uv) * 0.63661977 + 0.5) * G), vec2(G - 1.0));
  uint face = uint(ax * 2 + (m < 0.0 ? 1 : 0)) + salt;
  uint kx = (uint(c.x) + face * 512u) * HK1, ky = (uint(c.y) + face * 1024u) * HK2;
  if (hashQ(kx + 5u * HK1, ky + 9u * HK2) > occ) return vec3(0.0);
  vec2 r = hash22Q(uvec2(kx, ky));
  vec2 p = tan(((c + 0.2 + 0.6 * r) / G - 0.5) * 1.57079633);
  vec3 s;
  s[ax] = sg; s[(ax + 1) % 3] = p.x; s[(ax + 2) % 3] = p.y;
  s = normalize(s);
  float u = hashQ(kx + 71u * HK1, ky + 13u * HK2), w = hashQ(kx + 23u * HK1, ky + 57u * HK2);
  float F = min(f0 * pow(max(u, 1e-4), -0.8), 3.0), sig = max(0.9 * uPixAng, 0.0005) * (1.0 + 0.35 * smoothstep(0.2, 2.5, F));
  vec3 e = q - s;
  float g = exp(-dot(e, e) / (sig * sig));
  F *= 1.0 + tw * sin(uTime * (5.0 + 6.0 * w) + 40.0 * r.x);   /* twinkling, stronger near the horizon */
  return F * g * mix(vec3(0.75, 0.86, 1.1), vec3(1.15, 0.85, 0.6), w * w * w);
}
/* Stars and the Milky Way: a band along the galactic equator, wider and brighter toward the centre of the Galaxy, with dark dust along it */
vec3 starSky(vec3 d){
  vec3 q = vec3(dot(d, uEqX), dot(d, uEqY), dot(d, uEqZ));
  float sb = dot(q, vec3(-0.8676, -0.1979, 0.4560)), core = 0.5 + 0.5 * dot(q, vec3(-0.0550, -0.8734, -0.4839));
  float wB = mix(0.11, 0.20, core * core), band = exp(-sb * sb / (wB * wB)), tw = 0.3 * (1.0 - smoothstep(0.0, 0.6, d.y));
  vec3 col = starLayer(q, 48.0, 0.5, 0.012, 0u, tw) + starLayer(q, 130.0, 0.6, 0.005, 7u, tw) * (0.5 + 1.8 * band);
  if (band > 0.01){
    vec3 x = q * 5.0 + 20.0;
    float n = 0.5 * mistNoise(x) + 0.27 * mistNoise(x * 2.1 + 3.0) + 0.15 * mistNoise(x * 4.4 + 7.0) + 0.08 * mistNoise(x * 9.0 + 11.0);
    float dn = 0.6 * mistNoise(x * 1.7 + 31.0) + 0.4 * mistNoise(x * 4.1 + 17.0), rs = (sb + 0.015) / (0.35 * wB);
    float dust = 0.8 * exp(-rs * rs) * smoothstep(0.36, 0.62, dn);
    col += 0.034 * band * (0.22 + 0.78 * core * core) * (0.35 + 1.3 * n) * (1.0 - dust)
         * mix(vec3(0.75, 0.87, 1.1), vec3(1.1, 0.92, 0.76), core * core * core);
  }
  return col * uStarK * smoothstep(0.0, 0.16, d.y);   /* thick air at the horizon */
}

void main(){
  vec3 d = normalize(uF + uR * vUV.x + uU * vUV.y);
  if (rayStartsUnder(d)){
    underInit(1e4);
    /* right at the line of the water a ray up is out of it at once and has gathered no light: a black line. There the water is shown as it is seen level */
    vec3 b = uNearSurf > 0.5 ? normalize(vec3(d.x + 1e-4, min(d.y, 0.0), d.z)) : d;
    frag = vec4(frameStep(toneNoise(underBody(b, uCamDepth), (hash21(gl_FragCoord.xy) - 0.5) / 255.0), gl_FragCoord.xy), 1.0);
    return;
  }   /* the ray starts under water: the background is the water body */
  vec3 dU = vec3(d.x, max(d.y, 0.0), d.z);
  vec3 c = skySun(dU, uSun);
  float cloud = cloudA(dU), open = 1.0 - cloud;   /* what the clouds leave of the moon and the stars */
  float inM = 0.0;
  vec3 eM = discOff(d, uMoon, uMoonQ.y);
  float MOON_R = uMoonQ.x, m2 = dot(eM, eM);
  if (uMoonC.r > 0.0 && m2 < 4.0 * MOON_R * MOON_R){
    vec2 m = vec2(dot(eM, uMoonAx), dot(eM, cross(uMoon, uMoonAx))) / MOON_R;
    float r = length(m), z = sqrt(max(1.0 - r * r, 0.0));
    inM = 1.0 - smoothstep(-0.7, 0.7, (r - 1.0) * MOON_R / uPixAng);
    float lit = pow(max(m.x * uMoonPh.x + z * uMoonPh.y, 0.0), 0.5);
    float seas = smoothstep(0.42, 0.62, 0.65 * vnoise(m * 1.9 + vec2(17.3, 5.1)) + 0.35 * vnoise(m * 4.3 + vec2(3.7, 29.2)));
    c += open * inM * uMoonC * lit * mix(1.0, 0.55, seas);
  }
  if (uStarK > 0.0 && d.y > 0.0) c += open * (1.0 - inM) * starSky(d);
  c = addSun(c, d, uSun, uPixAng, cloud);
  if (uMoonG.r > 0.0){
    /* glow of the moon; in thin clouds a corona: a pale patch with a brownish rim (diffraction on droplets) */
    float rim = sqrt(m2) - 0.045, thin = 4.0 * cloud * open;
    c += (uMoonG * glareAt(m2, MOON_R) * exp(-3.0 * cloud)
        + uMoonG * thin * (0.5 * exp(-m2 / 0.0011) + vec3(0.16, 0.09, 0.05) * exp(-rim * rim / 0.00012)));
  }
  if (uMist > 0.0){
    float tauM = 0.015 * uMist * 4.0 * exp(-max(uCam.y, 0.0) / 4.0) / max(d.y, 0.02);   /* haze at the horizon */
    c = mix(c, uMistC, 1.0 - exp(-tauM));
  }
  /* A downward ray that missed the water goes through the water body (the lens is partly under a wave): the water colour instead of the sky.
     A narrow band at the horizon stays sky: there the water mesh ends at the far radius. */
  if (d.y < -0.03) c = mix(c, underBody(d, uCamDepth), smoothstep(0.03, 0.08, -d.y));   /* above that the weight is 0 */
  /* ±half a level of noise: the dark night gradient takes few 8-bit levels and would show as bands */
  frag = vec4(frameStep(toneNoise(c, (hash21(gl_FragCoord.xy) - 0.5) / 255.0), gl_FragCoord.xy), 1.0);
}
