/* Of every page: the canvas and the box that shows an error */
const canvas = document.getElementById('c');
const errBox = document.getElementById('err');
function showError(msg){ errBox.style.display = 'flex'; errBox.textContent = msg; }
