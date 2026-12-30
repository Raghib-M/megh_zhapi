/* Service Worker extension for PWA Web Share Target (মেঘঝাঁপি) */
const MJ_SHARE_CACHE = 'meghjhanpi-share-target-v1';

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'POST') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin || url.searchParams.get('shared') !== '1') {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const formData = await req.formData();
        const title = String(formData.get('title') || '').slice(0, 200);
        const text = String(formData.get('text') || '').slice(0, 8000);
        const sharedUrl = String(formData.get('url') || '').slice(0, 2000);
        const rawFiles = formData.getAll('files');

        await caches.delete(MJ_SHARE_CACHE);
        const cache = await caches.open(MJ_SHARE_CACHE);
        let fileCount = 0;

        for (const item of rawFiles) {
          if (!item || typeof item === 'string' || typeof item.arrayBuffer !== 'function') continue;
          const headers = new Headers({
            'Content-Type': item.type || 'application/octet-stream',
            'X-MJ-File-Name': encodeURIComponent(item.name || `shared-${fileCount + 1}`),
          });
          await cache.put(`/__mj_share__/file-${fileCount}`, new Response(item, { status: 200, headers }));
          fileCount += 1;
        }

        await cache.put(
          '/__mj_share__/meta.json',
          new Response(JSON.stringify({ title, text, url: sharedUrl, fileCount }), {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          })
        );
      } catch {
        // Proceed to app so the user can retry cleanly
      }
      return Response.redirect('/?share-pending=1', 303);
    })()
  );
});
