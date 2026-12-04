const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { getJwtSecret } = require('../config/jwt');
const { corsOptions } = require('../config/cors');

let io = null;

function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: corsOptions
  });

  // Authenticate socket connections using JWT
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token || 
                    (socket.handshake.headers?.authorization && socket.handshake.headers.authorization.split(' ')[1]);

      if (!token) {
        return next(new Error('Authentication error: No token provided'));
      }

      const decoded = jwt.verify(token, getJwtSecret());
      socket.user = decoded; // { id, role, email, canteen_id (if admin), usn (if student) }
      next();
    } catch (err) {
      console.warn('Socket authentication failed:', err.message);
      next(new Error('Authentication error: Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    // 0. Automatically join student's personal room for real-time order history tracking
    if (socket.user && socket.user.role === 'student') {
      const studentRoom = `student_${socket.user.id}`;
      socket.join(studentRoom);
    }

    // 1. Join Order Room (Students can only join their OWN orders, Admins can only join orders for their canteen)
    socket.on('join_order', async (data) => {
      try {
        const orderId = Number(data?.orderId);
        if (!Number.isSafeInteger(orderId) || orderId <= 0) {
          return socket.emit('error', { message: 'Invalid order ID' });
        }

        const [orders] = await pool.query(
          'SELECT student_id, canteen_id FROM orders WHERE order_id = ?',
          [orderId]
        );

        if (orders.length === 0) {
          return socket.emit('error', { message: 'Order not found' });
        }

        const order = orders[0];

        // Authorization check:
        if (socket.user.role === 'student') {
          if (Number(order.student_id) !== Number(socket.user.id)) {
            return socket.emit('error', { message: 'Forbidden: You can only track your own orders' });
          }
        } else if (socket.user.role === 'admin') {
          if (Number(order.canteen_id) !== Number(socket.user.canteen_id)) {
            return socket.emit('error', { message: 'Forbidden: You can only view orders for your assigned canteen' });
          }
        } else {
          return socket.emit('error', { message: 'Forbidden role' });
        }

        const roomName = `order_${orderId}`;
        socket.join(roomName);
        socket.emit('joined_order', { orderId, room: roomName });
      } catch (err) {
        console.error('Error handling join_order:', err);
        socket.emit('error', { message: 'Internal server error while joining order room' });
      }
    });

    // 2. Join Canteen Room (Admin for assigned canteen, or public queue updates)
    socket.on('join_canteen', (data) => {
      try {
        const canteenId = Number(data?.canteenId);
        if (!Number.isSafeInteger(canteenId) || canteenId <= 0) {
          return socket.emit('error', { message: 'Invalid canteen ID' });
        }

        if (socket.user.role === 'admin') {
          // Admin can only join their ASSIGNED canteen admin room
          if (Number(socket.user.canteen_id) !== canteenId) {
            return socket.emit('error', {
              message: `Forbidden: Admin is assigned to Canteen #${socket.user.canteen_id}`
            });
          }
          const adminRoom = `canteen_admin_${canteenId}`;
          socket.join(adminRoom);
          socket.emit('joined_canteen', { canteenId, room: adminRoom });
        } else {
          // Students / Public can join the public queue updates room for that canteen
          const publicRoom = `canteen_public_${canteenId}`;
          socket.join(publicRoom);
          socket.emit('joined_canteen', { canteenId, room: publicRoom });
        }
      } catch (err) {
        console.error('Error handling join_canteen:', err);
        socket.emit('error', { message: 'Internal server error while joining canteen room' });
      }
    });

    // Clients are strictly forbidden from emitting status updates or mutating orders over sockets.
    socket.on('update_order_status', () => {
      socket.emit('error', {
        message: 'Direct status mutations over socket are disallowed. Use the authenticated REST API.'
      });
    });

    socket.on('disconnect', () => {
      // Disconnect cleanly
    });
  });

  return io;
}

function getIO() {
  return io;
}

// Broadcast order status change to student order room and admin room
function notifyOrderStatus(orderId, canteenId, statusData) {
  if (!io) return;

  const payload = {
    orderId,
    canteenId,
    order_status: statusData.order_status,
    payment_status: statusData.payment_status,
    message: statusData.message,
    estimated_ready_time: statusData.estimated_ready_time,
    timestamp: new Date().toISOString()
  };

  // 1. Emit to student's specific order room
  io.to(`order_${orderId}`).emit('order_status_updated', payload);

  // 2. Emit to student's personal account room (for live order history updates)
  if (statusData.student_id) {
    io.to(`student_${statusData.student_id}`).emit('order_status_updated', payload);
  }

  // 3. Emit to canteen admin room
  io.to(`canteen_admin_${canteenId}`).emit('canteen_order_updated', {
    orderId,
    canteenId,
    order_status: statusData.order_status,
    payment_status: statusData.payment_status,
    timestamp: new Date().toISOString()
  });

  // 3. Emit queue update to both rooms
  if (statusData.queueInfo) {
    io.to(`canteen_admin_${canteenId}`).emit('queue_updated', statusData.queueInfo);
    io.to(`canteen_public_${canteenId}`).emit('queue_updated', statusData.queueInfo);
  }
}

// Broadcast new incoming order to canteen admin
function notifyNewOrder(canteenId, orderData) {
  if (!io) return;

  io.to(`canteen_admin_${canteenId}`).emit('new_order', {
    order: orderData,
    canteenId,
    timestamp: new Date().toISOString()
  });

  if (orderData.queueInfo) {
    io.to(`canteen_admin_${canteenId}`).emit('queue_updated', orderData.queueInfo);
    io.to(`canteen_public_${canteenId}`).emit('queue_updated', orderData.queueInfo);
  }
}

// Broadcast live queue & waiting estimation
function notifyQueueUpdate(canteenId, queueInfo) {
  if (!io) return;
  io.to(`canteen_admin_${canteenId}`).emit('queue_updated', queueInfo);
  io.to(`canteen_public_${canteenId}`).emit('queue_updated', queueInfo);
}

module.exports = {
  initSocket,
  getIO,
  notifyOrderStatus,
  notifyNewOrder,
  notifyQueueUpdate
};
