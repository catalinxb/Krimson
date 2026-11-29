require('dotenv').config();
const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const app = require('./server');

const PORT = parseInt(process.env.PORT, 10) || 3001;
const HTTPS_PORT = parseInt(process.env.HTTPS_PORT, 10) || 3443;
const SERVER_HOST = process.env.SERVER_HOST || '0.0.0.0';
const USE_HTTPS = process.env.USE_HTTPS === 'true' || false;
const NODE_ENV = process.env.NODE_ENV || 'development';

let server;
let httpsServer;

function createSelfSignedCerts() {
  const certsDir = path.join(__dirname, 'certs');
  if (!fs.existsSync(certsDir)) {
    fs.mkdirSync(certsDir, { recursive: true });
  }

  const keyPath = path.join(certsDir, 'key.pem');
  const certPath = path.join(certsDir, 'cert.pem');

  if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
    try {
      const { execSync } = require('child_process');
      console.log('Generating self-signed SSL certificates for development...');
      execSync(
        `openssl req -x509 -newkey rsa:2048 -keyout "${keyPath}" -out "${certPath}" -days 365 -nodes -subj "/C=US/ST=State/L=City/O=Krimson/CN=localhost"`,
        { stdio: 'inherit' }
      );
      console.log('Self-signed certificates generated successfully');
    } catch (error) {
      console.error('Failed to generate self-signed certificates:', error.message);
      return null;
    }
  }

  try {
    return {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath)
    };
  } catch (error) {
    console.error('Failed to read SSL certificates:', error.message);
    return null;
  }
}

function getSSLCredentials() {
  const certPath = process.env.SSL_CERT_PATH;
  const keyPath = process.env.SSL_KEY_PATH;

  if (certPath && keyPath && fs.existsSync(certPath) && fs.existsSync(keyPath)) {
    try {
      return {
        key: fs.readFileSync(keyPath),
        cert: fs.readFileSync(certPath)
      };
    } catch (error) {
      console.error('Failed to read provided SSL certificates:', error.message);
    }
  }

  if (NODE_ENV === 'development') {
    return createSelfSignedCerts();
  }

  return null;
}

function startServers() {
  const sslCredentials = USE_HTTPS ? getSSLCredentials() : null;

  if (sslCredentials) {
    httpsServer = https.createServer(sslCredentials, app);
    httpsServer.listen(HTTPS_PORT, SERVER_HOST, () => {
      console.log(`HTTPS Server running on https://${SERVER_HOST}:${HTTPS_PORT}`);
      if (SERVER_HOST === '0.0.0.0') {
        console.log(`(Accessible from any network interface at https://<your-ip>:${HTTPS_PORT})`);
      }
    });

    http.createServer((req, res) => {
      res.writeHead(301, { Location: `https://localhost:${HTTPS_PORT}${req.url}` });
      res.end();
    }).listen(PORT, SERVER_HOST, () => {
      console.log(`HTTP redirect server running on http://${SERVER_HOST}:${PORT} (redirects to HTTPS)`);
    });

    server = httpsServer;
  } else {
    server = app.listen(PORT, SERVER_HOST, () => {
      console.log(`Server running on http://${SERVER_HOST}:${PORT}`);
      if (SERVER_HOST === '0.0.0.0') {
        console.log(`(Accessible from any network interface at http://<your-ip>:${PORT})`);
      }
      if (USE_HTTPS) {
        console.warn('Warning: HTTPS was requested but SSL certificates are not available');
      }
    });
  }

  return server;
}

// Ensure roles + admin account exist before accepting traffic
require('./lib/bootstrap').bootstrap().finally(() => {
  server = startServers();
});

// Handle graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  server.close(() => {
    console.log('Process terminated');
  });
  if (httpsServer) {
    httpsServer.close();
  }
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully');
  server.close(() => {
    console.log('Process terminated');
  });
  if (httpsServer) {
    httpsServer.close();
  }
});