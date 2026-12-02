import express from 'express';
import net from 'net';
import authMiddleware from '../middleware/middleware.auth.js';

const router = express.Router();

// POST /api/printer/lan — Send raw ESC/POS bytes to a LAN thermal printer (e.g., ATPOS HL-300 on port 9100)
router.post('/lan', authMiddleware, async (req, res) => {
  const { ip, port = 9100, dataBase64 } = req.body;

  if (!ip || !String(ip).trim()) {
    return res.status(400).json({ message: 'Printer LAN IP address is required.' });
  }
  if (!dataBase64) {
    return res.status(400).json({ message: 'No print data provided.' });
  }

  const targetIp = String(ip).trim();
  const targetPort = Number(port) || 9100;
  const buffer = Buffer.from(dataBase64, 'base64');

  const socket = new net.Socket();
  let settled = false;

  const finish = (status, body) => {
    if (settled) return;
    settled = true;
    try { socket.destroy(); } catch { /* ignore */ }
    res.status(status).json(body);
  };

  socket.setTimeout(4500);

  socket.on('timeout', () => {
    finish(504, {
      message: `Connection to printer ${targetIp}:${targetPort} timed out. Check LAN cable and printer IP.`,
    });
  });

  socket.on('error', (err) => {
    finish(502, {
      message: `Could not reach printer at ${targetIp}:${targetPort} (${err.code || err.message}).`,
    });
  });

  socket.connect(targetPort, targetIp, () => {
    socket.write(buffer, (writeErr) => {
      if (writeErr) {
        return finish(500, { message: 'Failed writing to printer: ' + writeErr.message });
      }
      socket.end(() => {
        finish(200, { ok: true, message: `Printed to ${targetIp}:${targetPort}` });
      });
    });
  });
});

export default router;
