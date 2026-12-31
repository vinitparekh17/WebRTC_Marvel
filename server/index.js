import { createServer } from 'node:http';
const port = +process.env.PORT || 5173, http = createServer();
const { createServer: vite } = await import('vite'); const v = await vite({ server: { middlewareMode: true, hmr: false } }); http.on('request', v.middlewares); http.listen(port, () => console.log(`http://localhost:${port}`));
