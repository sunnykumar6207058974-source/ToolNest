// Local test helper: expose only this relay through a public tunnel, not the app.
import http from 'node:http';
const webhookPath = '/api/billing/razorpay/webhook';
const server = http.createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== webhookPath) { res.writeHead(404); res.end(); return; }
  const chunks = []; let size = 0;
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 1024 * 1024) { res.writeHead(413); res.end(); return; }
      chunks.push(chunk);
    }
    const upstream = await fetch(`http://127.0.0.1:4000${webhookPath}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': String(req.headers['x-razorpay-signature'] || ''),
        'x-razorpay-event-id': String(req.headers['x-razorpay-event-id'] || ''),
      },
      body: Buffer.concat(chunks), signal: AbortSignal.timeout(20000),
    });
    res.writeHead(upstream.status, { 'content-type': 'application/json' });
    res.end(await upstream.text());
    console.log(`Webhook forwarded: HTTP ${upstream.status}`);
  } catch {
    res.writeHead(502); res.end('{"error":"Local backend unavailable"}');
    console.error('Webhook forwarding failed; check the backend on port 4000.');
  }
});
server.requestTimeout = 25000;
server.listen(4010, '127.0.0.1', () => console.log(`Webhook-only relay: http://127.0.0.1:4010${webhookPath}`));
process.on('SIGINT', () => server.close());
