// PM2 process file for the DigitalOcean droplet.
// Start/reload: pm2 startOrReload ecosystem.config.cjs --update-env
// The API and worker read apps/api/.env; the web app reads its env from here.

module.exports = {
  apps: [
    {
      name: 'wtflo-api',
      cwd: './apps/api',
      script: 'dist/main.js',
      env: { NODE_ENV: 'production' },
      max_memory_restart: '512M',
      kill_timeout: 10000,
      time: true,
    },
    {
      name: 'wtflo-worker',
      cwd: './apps/api',
      script: 'dist/worker.js',
      env: { NODE_ENV: 'production' },
      max_memory_restart: '512M',
      // Give in-flight jobs time to finish on restart.
      kill_timeout: 30000,
      time: true,
    },
    {
      name: 'wtflo-web',
      cwd: './apps/web',
      script: 'node_modules/next/dist/bin/next',
      args: 'start --port 3000 --hostname 127.0.0.1',
      env: {
        NODE_ENV: 'production',
        API_INTERNAL_URL: 'http://127.0.0.1:4000',
      },
      max_memory_restart: '768M',
      time: true,
    },
  ],
};
