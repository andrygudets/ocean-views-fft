/* The ocean of the page is ready (js/app/page.js, loading.js). */
const ocean = loading.work.ready();
loading.show(0.9, 'loadFrame');
/* What stands in a scene, for the change of the scene (controls.js, main.js): this page has no objects */
const sceneObjects = { *make(){}, choose(){}, ready: () => true, walk: (a, b) => b };
