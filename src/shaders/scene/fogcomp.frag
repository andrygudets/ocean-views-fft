uniform sampler2D uFog;         /* туман брызг в половинном разрешении, альфа предумножена */
in vec2 vUV;
out vec4 frag;
/* Наложение тумана брызг на кадр: билинейная выборка, смешивание ONE, ONE_MINUS_SRC_ALPHA. */
void main(){ frag = texture(uFog, vUV * 0.5 + 0.5); }
