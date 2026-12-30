/* A node of the mesh: its rest point and the step to its neighbours there, m. The waves move the water at the camera aside: this shift (scene/fanrows.vert) is taken back near the camera, one for all the nodes, and fades
   over cam.fanL. The rest of what the waves do is left to the margin of the mesh. fan — the place, cell — sides of a cell there, m */
struct FanRest { p: vec2f, step: f32, }
fn fanRest(fan: FanPlace, cell: vec2f) -> FanRest {
  return FanRest(fan.p + cam.shift * exp(-distance(fan.p, cam.eyeXZ) / cam.fanL), max(cell.x, cell.y));
}
