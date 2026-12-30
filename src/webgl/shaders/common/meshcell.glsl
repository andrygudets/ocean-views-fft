/* A vertex of the water mesh belongs to one cell (common/scene/radial.js, radMeshOf): aPos = (4·column + corner, row). The two triangles of the cell are cut along the diagonal that lies higher, and that is the one along
   a crest: with one diagonal for all, every cell cut the crests that run across it into a tooth. Where the choice changes both diagonals give the same surface, so nothing jumps.
   The corners go around the cell — a (0, 0), c (0, 1), d (1, 1), b (1, 0) — and the cut goes from the second to the fourth: b–c, or, turned by one corner, a–d */
layout(location = 0) in vec2 aPos;
uniform highp sampler2D uNodeP;              /* the map of the nodes (scene/nodes.frag): place */
ivec2 cellNode(out ivec2 cell, out bool turned){
  ivec2 v = ivec2(aPos + 0.5);
  cell = ivec2(v.x >> 2, v.y);
  float a = texelFetch(uNodeP, cell, 0).y, b = texelFetch(uNodeP, cell + ivec2(1, 0), 0).y, c = texelFetch(uNodeP, cell + ivec2(0, 1), 0).y, d = texelFetch(uNodeP, cell + 1, 0).y;
  turned = a + d > b + c;
  int k = ((v.x & 3) + (turned ? 1 : 0)) & 3;
  return cell + ivec2(k >> 1, (k == 1 || k == 2) ? 1 : 0);
}
