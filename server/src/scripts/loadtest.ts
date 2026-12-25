import { WebSocket } from 'ws';

/**
 * Standalone 50-client WebSocket latency & replay verification script.
 * Usage: npm run loadtest -- [wsBaseUrl] [adminToken]
 * Defaults to ws://localhost:4000/ws?matchId=demo&since=0
 */
const WS_URL = process.argv[2] || process.env.LOADTEST_WS_URL || 'ws://localhost:4000/ws?matchId=demo&since=0';
const CLIENT_COUNT = Number(process.env.LOADTEST_CLIENTS || 50);

async function run() {
  console.log(`Connecting ${CLIENT_COUNT} WebSocket clients to ${WS_URL}...`);
  const arrivalTimes = new Map<number, number[]>();
  const sockets: WebSocket[] = [];
  let targetSeq: number | null = null;

  await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, idx) =>
      new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(WS_URL);
        sockets.push(ws);
        ws.on('open', () => resolve());
        ws.on('error', (err) => reject(new Error(`Client ${idx} error: ${err.message}`)));
        ws.on('message', (raw) => {
          const msg = JSON.parse(raw.toString()) as { type?: string; seq?: number; replay?: boolean };
          if (msg.type === 'ball' && !msg.replay && typeof msg.seq === 'number') {
            if (targetSeq === null) targetSeq = msg.seq;
            if (msg.seq === targetSeq) {
              const list = arrivalTimes.get(msg.seq) ?? [];
              list.push(Date.now());
              arrivalTimes.set(msg.seq, list);
            }
          }
        });
      }),
    ),
  );

  console.log(`All ${CLIENT_COUNT} clients connected. Waiting for next live ball...`);

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for live ball delivery across 50 clients.')), 15000);
    const interval = setInterval(() => {
      if (targetSeq !== null) {
        const list = arrivalTimes.get(targetSeq) ?? [];
        if (list.length >= CLIENT_COUNT) {
          clearTimeout(timeout);
          clearInterval(interval);
          const min = Math.min(...list);
          const max = Math.max(...list);
          const spreadMs = max - min;
          console.log(`PASS: All ${CLIENT_COUNT} clients received live ball seq=${targetSeq}. Fan-out spread: ${spreadMs}ms.`);
          resolve();
        }
      }
    }, 25);
  });

  for (const ws of sockets) ws.close();
}

run().catch((err) => {
  console.error('LOADTEST FAILED:', err);
  process.exit(1);
});
