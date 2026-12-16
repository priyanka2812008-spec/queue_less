const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

let io = null;

function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: env.clientUrl === '*' ? '*' : [env.clientUrl, 'http://localhost:5173', 'http://localhost:3000'],
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (!token) {
      socket.user = null;
      return next();
    }
    try {
      const decoded = jwt.verify(token, env.jwtSecret);
      socket.user = decoded;
    } catch {
      socket.user = null;
    }
    next();
  });

  io.on('connection', (socket) => {
    socket.join('hospital:live');

    if (socket.user) {
      socket.join(`user:${socket.user.userId}`);
      socket.join(`role:${socket.user.role}`);
    }

    socket.on('join:doctor', (doctorId) => {
      if (doctorId) socket.join(`doctor:${doctorId}`);
    });

    socket.on('leave:doctor', (doctorId) => {
      if (doctorId) socket.leave(`doctor:${doctorId}`);
    });

    socket.on('join:department', (departmentId) => {
      if (departmentId) socket.join(`department:${departmentId}`);
    });

    socket.on('disconnect', () => {
      // cleanup handled automatically by socket.io
    });
  });

  return io;
}

function getIO() {
  return io;
}

function emitQueueUpdate({ doctorId, departmentId, summary }) {
  if (!io) return;
  const payload = {
    doctorId: String(doctorId),
    departmentId: departmentId ? String(departmentId) : undefined,
    summary,
    timestamp: new Date().toISOString(),
  };
  io.to(`doctor:${doctorId}`).emit('queue:updated', payload);
  if (departmentId) {
    io.to(`department:${departmentId}`).emit('queue:updated', payload);
  }
  io.to('hospital:live').emit('queue:updated', payload);
}

function emitDoctorStatus({ doctorId, departmentId, status, avgConsultMinutes }) {
  if (!io) return;
  const payload = {
    doctorId: String(doctorId),
    departmentId: departmentId ? String(departmentId) : undefined,
    status,
    avgConsultMinutes,
    timestamp: new Date().toISOString(),
  };
  io.to('hospital:live').emit('doctor:status_changed', payload);
}

function emitWorkloadUpdate(workloadSnapshot) {
  if (!io) return;
  io.to('role:Admin').emit('workload:updated', workloadSnapshot);
  io.to('role:Receptionist').emit('workload:updated', workloadSnapshot);
  io.to('hospital:live').emit('workload:updated', { timestamp: new Date().toISOString() });
}

function emitNotification(userId, notification) {
  if (!io || !userId) return;
  io.to(`user:${String(userId)}`).emit('notification:new', notification);
}

function emitEmergencyAlert(alertPayload) {
  if (!io) return;
  io.to('hospital:live').emit('emergency:alert', alertPayload);
}

module.exports = {
  initSocket,
  getIO,
  emitQueueUpdate,
  emitDoctorStatus,
  emitWorkloadUpdate,
  emitNotification,
  emitEmergencyAlert,
};
