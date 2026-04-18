const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3001;
const ALLOWED_USERS = new Set(['alice', 'bob']);

const app = express();
app.use(cors({ origin: '*' }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'audio-signaling-server' });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

const onlineUsers = new Map();

function emitPresence() {
  io.emit('users-presence', {
    alice: onlineUsers.has('alice'),
    bob: onlineUsers.has('bob')
  });
}

io.on('connection', (socket) => {
  const userId = String(socket.handshake.query.userId || '').toLowerCase();

  if (!ALLOWED_USERS.has(userId)) {
    socket.emit('error-message', 'Invalid user. Use alice or bob.');
    socket.disconnect(true);
    return;
  }

  const existing = onlineUsers.get(userId);
  if (existing && existing !== socket.id) {
    const oldSocket = io.sockets.sockets.get(existing);
    if (oldSocket) {
      oldSocket.emit('error-message', 'Logged in from another tab/device.');
      oldSocket.disconnect(true);
    }
  }

  onlineUsers.set(userId, socket.id);
  socket.data.userId = userId;
  emitPresence();

  socket.on('call-user', ({ to, offer }) => {
    if (!ALLOWED_USERS.has(to)) {
      socket.emit('error-message', 'Target user must be alice or bob.');
      return;
    }

    const targetSocketId = onlineUsers.get(to);
    if (!targetSocketId) {
      socket.emit('user-unavailable', { to });
      return;
    }

    io.to(targetSocketId).emit('incoming-call', {
      from: userId,
      offer
    });
  });

  socket.on('answer-call', ({ to, answer }) => {
    const targetSocketId = onlineUsers.get(to);
    if (!targetSocketId) {
      socket.emit('user-unavailable', { to });
      return;
    }

    io.to(targetSocketId).emit('call-answered', {
      from: userId,
      answer
    });
  });

  socket.on('ice-candidate', ({ to, candidate }) => {
    const targetSocketId = onlineUsers.get(to);
    if (!targetSocketId) {
      return;
    }

    io.to(targetSocketId).emit('ice-candidate', {
      from: userId,
      candidate
    });
  });

  socket.on('end-call', ({ to }) => {
    const targetSocketId = onlineUsers.get(to);
    if (!targetSocketId) {
      return;
    }

    io.to(targetSocketId).emit('call-ended', { from: userId });
  });

  socket.on('disconnect', () => {
    if (onlineUsers.get(userId) === socket.id) {
      onlineUsers.delete(userId);
    }
    emitPresence();
  });
});

server.listen(PORT, () => {
  console.log(`Signaling server running on http://localhost:${PORT}`);
});
