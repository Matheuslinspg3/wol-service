/**
 * server.js — Microserviço Wake-on-LAN
 * Recebe POST /wake com o token de autenticação e manda
 * o magic packet UDP para o MAC configurado.
 */
const http  = require('http');
const dgram = require('dgram');

const PORT       = process.env.PORT       || 3000;
const AUTH_TOKEN = process.env.AUTH_TOKEN || '';   // obrigatório
const WOL_MAC    = process.env.WOL_MAC    || '';   // ex: D8:43:AE:CB:99:AD
const WOL_HOST   = process.env.WOL_HOST   || '';   // ex: wol.aaaspace.xyz ou IP
const WOL_PORT   = parseInt(process.env.WOL_PORT, 10) || 9;

if (!AUTH_TOKEN) { console.error('AUTH_TOKEN nao configurado'); process.exit(1); }
if (!WOL_MAC)    { console.error('WOL_MAC nao configurado');    process.exit(1); }
if (!WOL_HOST)   { console.error('WOL_HOST nao configurado');   process.exit(1); }

function buildMagicPacket(mac) {
  const hex   = mac.replace(/[:\-]/g, '');
  const bytes = Buffer.from(hex, 'hex');
  const pkt   = Buffer.alloc(102);
  pkt.fill(0xff, 0, 6);
  for (let i = 0; i < 16; i++) bytes.copy(pkt, 6 + i * 6);
  return pkt;
}

function sendWol() {
  return new Promise((resolve, reject) => {
    const pkt  = buildMagicPacket(WOL_MAC);
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sock.once('error', (e) => { sock.close(); reject(e); });
    sock.bind(() => {
      sock.setBroadcast(true);
      sock.send(pkt, 0, pkt.length, WOL_PORT, WOL_HOST, (err) => {
        sock.close();
        err ? reject(err) : resolve();
      });
    });
  });
}

const server = http.createServer(async (req, res) => {
  // Health check
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true }));
  }

  // Pagina HTML simples para acionar pelo celular
  if (req.method === 'GET' && (req.url === '/' || req.url === '/wake')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ligar PC</title>
  <style>
    body { background:#0f0f13; color:#e8e8f0; font-family:sans-serif;
           display:flex; flex-direction:column; align-items:center;
           justify-content:center; min-height:100vh; margin:0; }
    h1 { font-size:22px; margin-bottom:8px; }
    p  { color:#8888a0; font-size:14px; margin-bottom:32px; }
    button { background:#06b6d4; color:#04222a; border:none; border-radius:14px;
             padding:20px 40px; font-size:20px; font-weight:700; cursor:pointer; }
    button:active { opacity:.7; }
    #status { margin-top:24px; font-size:14px; color:#8888a0; }
  </style>
</head>
<body>
  <h1>⚡ PC Control</h1>
  <p>Clique para ligar o PC remotamente</p>
  <button onclick="wake()">Ligar PC</button>
  <div id="status"></div>
  <script>
    async function wake() {
      document.getElementById('status').textContent = 'Enviando magic packet...';
      try {
        const r = await fetch('/wake', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ${AUTH_TOKEN}' }
        });
        const d = await r.json();
        document.getElementById('status').textContent = r.ok
          ? '✅ PC ligando em ~30 segundos!'
          : '❌ Erro: ' + d.error;
      } catch(e) {
        document.getElementById('status').textContent = '❌ ' + e.message;
      }
    }
  </script>
</body>
</html>`);
  }
  if (req.method === 'POST' && req.url === '/wake') {
    const auth = req.headers['authorization'] || '';
    if (auth !== `Bearer ${AUTH_TOKEN}`) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Nao autorizado' }));
    }
    try {
      await sendWol();
      console.log(`Magic packet enviado -> ${WOL_HOST}:${WOL_PORT} (${WOL_MAC})`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, message: 'Magic packet enviado' }));
    } catch (err) {
      console.error('Erro WoL:', err.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, () => console.log(`WoL service rodando na porta ${PORT}`));
