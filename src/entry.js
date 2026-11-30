const mode = new URLSearchParams(location.search).get('mode');

if (mode === 'pixel') import('./pixel.js');
else if (mode === 'stage') import('./stage.js');
else if (mode === 'signal') import('./signal.js');
else if (mode === 'trans') import('./transfer.js');
else if (mode === 'reg' && new URLSearchParams(location.search).has('show')) {
  import('./main.js');
  import('./show.js');
}
else if (mode === 'reg') import('./main.js');
else if (mode === 'uniform') import('./main.js');
else import('./main.js');
