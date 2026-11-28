import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { createApiRouter } from './src/server/routes.ts';
import { attachLiveVoiceWebSocket, createGeminiRouter } from './src/server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '12mb' }));

  const server = http.createServer(app);

  // Two dedicated noServer WebSocketServers: real-time community chat & Gemini Live voice
  const communityWss = new WebSocketServer({ noServer: true });
  const liveWss = new WebSocketServer({ noServer: true });

  attachLiveVoiceWebSocket(liveWss);

  const broadcastCommunity = (payload: Record<string, unknown>) => {
    const serialized = JSON.stringify(payload);
    for (const client of communityWss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  };

  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    const wsProtocol = request.headers['sec-websocket-protocol'];
    if (urlPath === '/ws/live') {
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        liveWss.emit('connection', ws, request);
      });
    } else if (urlPath === '/ws/community') {
      communityWss.handleUpgrade(request, socket, head, (ws) => {
        communityWss.emit('connection', ws, request);
      });
    } else if (
      urlPath === '/__vite_hmr' &&
      (wsProtocol === 'vite-hmr' || wsProtocol === 'vite-ping')
    ) {
      // Handled by Vite's attached WebSocket listener on this HTTP server
      return;
    } else {
      socket.destroy();
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/ai', createGeminiRouter());
  app.use('/api', createApiRouter(broadcastCommunity));

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: {
          server,
          path: '/__vite_hmr',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Dry Ground Recovery server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
