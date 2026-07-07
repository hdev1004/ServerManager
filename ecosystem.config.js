module.exports = {
  apps: [{
    name: 'server-manager',
    script: 'main.py',
    interpreter: 'python',
    cwd: __dirname,
    env: {
      PORT: 8090,
    },
    watch: false,
    autorestart: true,
    max_restarts: 10,
  }]
};
