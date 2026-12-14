const films=[{"url":"film/nanxing-2027.mp4","bytes":30192362,"version":"763a9f42cd997a45"},{"url":"film/nanxing.mp4","bytes":22287942,"version":"7a8ed7ebee83d729"}];
// The build prepends the two originals' URLs, sizes and content versions.
// Only handle opt-in movie requests. Unmarked MP4s always bypass this worker.
const movies = new Map(films.map(film => [
  new URL(film.url + '?nx=' + film.version, self.location).href, film
]));
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const film = movies.get(event.request.url);
  if (!film || event.request.method !== 'GET' || !event.clientId) return;
  event.respondWith(self.clients.get(event.clientId).then(client =>
    client ? serve(client, film, event.request) : fetch(event.request)));
});

// A page owns both in-flight downloads and cached pieces. Transfer just the
// requested slice to the native decoder, including Safari's bytes=0-1 probe.
function read(client, version, start, end) {
  return new Promise((resolve, reject) => {
    const {port1, port2} = new MessageChannel();
    const timer = setTimeout(() => {
      port1.close();
      reject(Error('Film page stopped responding'));
    }, 18000);
    port1.onmessage = ({data}) => {
      clearTimeout(timer);
      port1.close();
      if (data?.byteLength) resolve(new Uint8Array(data));
      else reject(Error('Film range unavailable'));
    };
    client.postMessage({type:'nx-range',version,start,end}, [port2]);
  });
}

function serve(client, {bytes,version}, request) {
  const range = request.headers.get('Range');
  const match = range?.match(/^bytes=(\d*)-(\d*)$/i);
  if (range && (!match || !(match[1] || match[2]))) return fetch(request);
  let start = 0, end = bytes - 1;
  if (match) {
    if (!match[1]) start = Math.max(0, bytes - Number(match[2]));
    else {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    }
  }
  if (start > end) return new Response(null, {status:416, headers:{'Content-Range':'bytes */'+bytes}});
  const headers = {
    'Content-Type':'video/mp4', 'Accept-Ranges':'bytes',
    'Content-Length':String(end - start + 1), 'Cache-Control':'no-store'
  };
  if (match) headers['Content-Range'] = 'bytes '+start+'-'+end+'/'+bytes;
  let cancelled = false;
  const body = new ReadableStream({
    async pull(controller) {
      const slice = await read(client, version, start, end);
      if (cancelled) return;
      controller.enqueue(slice);
      start += slice.byteLength;
      if (start > end) controller.close();
    },
    cancel() { cancelled = true; }
  });
  return new Response(body, {status:match ? 206 : 200, headers});
}
