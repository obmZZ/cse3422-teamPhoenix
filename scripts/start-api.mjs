// Cross-platform launcher for `npm start`: set NODE_ENV before the API module
// reads configuration, without relying on a POSIX-only env-var prefix.
process.env.NODE_ENV = 'production';
await import('../apps/api/dist/server.js');
