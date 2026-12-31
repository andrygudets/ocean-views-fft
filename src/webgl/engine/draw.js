/* Fullscreen rectangle for texture passes and binding a texture to a uniform. */
const quadVAO = gpuNew('VertexArray');
gl.bindVertexArray(quadVAO);
const quadBuf = gpuNew('Buffer');
gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

function bindTex(p, name, tex, unit){
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(tex.deep ? gl.TEXTURE_3D : tex.layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, tex);
  gl.uniform1i(p.u(name), unit);
}
function fullscreen(){
  gl.bindVertexArray(quadVAO);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
