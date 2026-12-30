/* Middle passes of the FFT of the ripples: as simulation/fft.frag, one texture */
const int RN = 256;
uniform sampler2D uIn0;
uniform int uHoriz, uSub, uTile;   /* uTile — the tile that the last pass writes, into a layer of its own; 0 for the others */
out vec4 frag;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy) + ivec2(uTile * RN, 0);
  int c0 = (p.x / RN) * RN, idx = uHoriz == 1 ? p.x - c0 : p.y, base = fftBase(idx, uSub);
  vec2 w1, w2, w3;
  fftTw(idx, uSub, w1, w2, w3);
  ivec2 p0 = uHoriz == 1 ? ivec2(c0 + base, p.y) : ivec2(p.x, base), st = uHoriz == 1 ? ivec2(RN / 4, 0) : ivec2(0, RN / 4);
  frag = fftB(texelFetch(uIn0, p0, 0), texelFetch(uIn0, p0 + st, 0), texelFetch(uIn0, p0 + 2 * st, 0), texelFetch(uIn0, p0 + 3 * st, 0), w1, w2, w3);
}
