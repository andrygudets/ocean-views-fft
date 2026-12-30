/* The ocean is made: what the panel and the camera ask for in js/app/controls.js and flight.js. Objects are not drawn by this page yet */
const ocean = loading.work.ready();
loading.show(0.9, 'loadFrame');
const sceneObjects = { *make(){}, choose(){}, ready: () => true };
document.getElementById('gpuinfo').remove();   /* the list of formats belongs to WebGL */
for (const id of ['wire', 'debug']) document.getElementById(id).closest('.row').style.display = 'none';
