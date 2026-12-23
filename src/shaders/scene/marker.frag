/* Map of the markers of the objects, drawn as the picture for the refracted rays: number of the object from 1, times it is above the threshold of the eye (below 1 it is not seen), the way to it, m */
flat in vec2 vMark;
in float vAway;
out vec4 frag;
void main(){ frag = vec4(vMark, vAway, 1.0); }
