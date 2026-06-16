import index from "./index.html";

const PORT = Number(process.env.PORT) || 5188;

Bun.serve({
  port: PORT,
  routes: {
    "/": index,
  },
  development: { hmr: true, console: true },
});

console.log(`NEON CITADEL running at http://localhost:${PORT}`);
