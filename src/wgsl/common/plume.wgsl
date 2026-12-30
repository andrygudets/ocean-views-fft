/* Sea spray plume field: R — density, G — age in seconds */
fn plumeSample(tex: texture_2d<f32>, uv: vec2f) -> vec2f { return textureSampleLevel(tex, wrapS, uv, 0.0).rg; }
