/* A node of the mesh: its rest point and the step to its neighbours there, m. The waves move the water at the camera aside: this shift (scene/fanrows.vert) is taken back near the camera, one for all the nodes, and fades
   over uFanL. The rest of what the waves do is left to the margin of the mesh. fan — the place, cell — sides of a cell there, m */
flat in vec2 vRow, vShift;
struct FanRest { vec2 p; float step; };
FanRest fanRest(FanPlace fan, vec2 cell){
  return FanRest(fan.p + vShift * exp(-distance(fan.p, uEyeXZ) / uFanL), max(cell.x, cell.y));
}
