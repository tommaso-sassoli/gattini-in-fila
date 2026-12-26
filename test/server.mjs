// Ambiente di prova: pagina statica e broker MQTT locale. Uso: node test/server.mjs [porta]
import { Aedes } from 'aedes'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { WebSocketServer, createWebSocketStream } from 'ws'

export async function serve(port = 0) {
  const aedes = await Aedes.createBroker()
  const http = createServer((_q, r) => { r.setHeader('content-type', 'text/html'); r.end(readFileSync(new URL('../dist/index.html', import.meta.url))) })
  const wss = new WebSocketServer({ server: http, handleProtocols: () => 'mqtt' })
  wss.on('connection', (ws, req) => { const s = createWebSocketStream(ws); s.on('error', () => {}); aedes.handle(s, req) })
  await new Promise(r => http.listen(port, '127.0.0.1', r))
  const p = http.address().port
  return { url: `http://localhost:${p}/`, broker: `ws://localhost:${p}/mqtt`, wss, close: () => { wss.clients.forEach(c => c.terminate()); http.close(); aedes.close() } }
}
if (process.argv[1]?.endsWith('server.mjs')) {
  const s = await serve(Number(process.argv[2] ?? 8123))
  console.log(s.url, s.broker, `\nNel browser: localStorage['gattini.brokers'] = '["${s.broker}"]'`)
}
