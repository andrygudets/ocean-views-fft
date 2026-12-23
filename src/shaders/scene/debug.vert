/* A rectangle of the debug view: uRect — its middle and half size, −1…1 of the frame */
layout(location = 0) in vec2 aUV;
uniform vec4 uRect;
out vec2 vUV;
void main(){ vUV = aUV; gl_Position = vec4(uRect.xy + uRect.zw * aUV, 0.0, 1.0); }
