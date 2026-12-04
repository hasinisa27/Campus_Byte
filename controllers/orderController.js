const crypto = require('crypto');
const Razorpay = require('razorpay');
const { pool } = require('../config/db');
const { notifyOrderStatus, notifyNewOrder, notifyQueueUpdate } = require('../sockets/socketManager');

const TIME_ZONE = 'Asia/Kolkata';

function getBusinessDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function normalizeItems(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    throw new Error('Choose between 1 and 50 food items.');
  }

  const seen = new Set();
  return items.map(({ food_id, quantity }) => {
    const foodId = Number(food_id);
    const qty = Number(quantity);
    if (!Number.isSafeInteger(foodId) || foodId <= 0 || !Number.isSafeInteger(qty) || qty < 1 || qty > 50) {
      throw new Error('Each item must have a valid food ID and quantity from 1 to 50.');
    }
    if (seen.has(foodId)) throw new Error('Each food item can appear only once in the cart.');
    seen.add(foodId);
    return { food_id: foodId, quantity: qty };
  });
}

function razorpayCredentials() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) {
    const error = new Error('Razorpay Test Mode credentials (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured on the server.');
    error.status = 503;
    throw error;
  }
  if (keyId.startsWith('rzp_live_')) {
    const error = new Error('Live Razorpay keys are not permitted here. Configure Razorpay Test Mode (rzp_test_*) credentials only.');
    error.status = 503;
    throw error;
  }
  if (!keyId.startsWith('rzp_test_')) {
    const error = new Error('Invalid Razorpay key format. Only Test Mode keys starting with rzp_test_ are allowed.');
    error.status = 503;
    throw error;
  }
  return { keyId, keySecret };
}

function getRazorpayClient() {
  const { keyId, keySecret } = razorpayCredentials();
  return {
    keyId,
    keySecret,
    client: new Razorpay({ key_id: keyId, key_secret: keySecret })
  };
}

function formatRazorpayError(err, fallbackMessage) {
  const statusCode = err?.statusCode || err?.status;
  const gatewayMsg = err?.error?.description || err?.message || fallbackMessage;
  if (statusCode === 401) {
    return {
      status: 502,
      message: 'Razorpay Test Mode authentication failed. Verify RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in backend/.env.'
    };
  }
  return {
    status: statusCode && statusCode >= 400 && statusCode < 600 ? statusCode : 502,
    message: gatewayMsg || fallbackMessage
  };
}

function timingSafeHexEqual(expected, supplied) {
  if (typeof supplied !== 'string' || !/^[a-f0-9]{64}$/i.test(supplied)) return false;
  const expectedBuffer = Buffer.from(expected, 'hex');
  const suppliedBuffer = Buffer.from(supplied, 'hex');
  return expectedBuffer.length === suppliedBuffer.length && crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
}

async function loadPricedItems(db, canteenId, requestedItems) {
  const items = normalizeItems(requestedItems);
  const foodIds = items.map((item) => item.food_id);
  const [rows] = await db.query(
    'SELECT food_id, food_name, price, availability, preparation_time FROM food_items WHERE food_id IN (?) AND canteen_id = ?',
    [foodIds, canteenId]
  );
  if (rows.length !== items.length) throw new Error('One or more items do not belong to the selected canteen.');

  const byId = new Map(rows.map((row) => [Number(row.food_id), row]));
  let totalPaise = 0;
  for (const item of items) {
    const food = byId.get(item.food_id);
    if (!food || !food.availability) throw new Error(`${food?.food_name || 'A selected item'} is unavailable.`);
    totalPaise += Math.round(Number(food.price) * 100) * item.quantity;
  }
  return { items, rows, byId, totalPaise, totalAmount: totalPaise / 100 };
}

// Queue entries are ordered by placement time; their stored food preparation
// times are summed, then the slowest item in the new order is added.
async function calculateCanteenWaitTime(canteenId, items = [], db = pool) {
  const today = getBusinessDate();
  const [queue] = await db.query(
    `SELECT o.order_id, o.order_status, COALESCE(MAX(f.preparation_time), 10) AS prep_minutes
     FROM orders o
     LEFT JOIN order_items oi ON oi.order_id = o.order_id
     LEFT JOIN food_items f ON f.food_id = oi.food_id
     WHERE o.canteen_id = ? AND o.token_date = ?
       AND o.order_status IN ('Order Placed', 'Order Accepted', 'Preparing')
     GROUP BY o.order_id, o.order_status, o.order_time
     ORDER BY o.order_time, o.order_id`,
    [canteenId, today]
  );

  let newOrderPrepMinutes = 10;
  if (items.length) {
    const foodIds = items.map((item) => item.food_id);
    const [foodRows] = await db.query(
      'SELECT MAX(preparation_time) AS max_prep FROM food_items WHERE food_id IN (?) AND canteen_id = ?',
      [foodIds, canteenId]
    );
    newOrderPrepMinutes = Number(foodRows[0]?.max_prep) || 10;
  }

  const queueMinutes = queue.reduce((sum, order) => sum + (Number(order.prep_minutes) || 10), 0);
  const expectedCollectionDate = new Date(Date.now() + (queueMinutes + newOrderPrepMinutes) * 60000);
  return {
    pendingOrders: queue.filter((order) => order.order_status === 'Order Placed').length,
    ordersPreparing: queue.filter((order) => ['Order Accepted', 'Preparing'].includes(order.order_status)).length,
    ordersAhead: queue.length,
    basePrepMinutes: newOrderPrepMinutes,
    estimatedWaitMinutes: queueMinutes + newOrderPrepMinutes,
    expectedCollectionTime: expectedCollectionDate.toISOString()
  };
}

exports.getWaitingEstimation = async (req, res) => {
  try {
    const canteenId = Number(req.params.canteenId);
    if (!Number.isSafeInteger(canteenId) || canteenId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid canteen ID.' });
    }
    const [canteens] = await pool.query('SELECT canteen_id FROM canteens WHERE canteen_id = ?', [canteenId]);
    if (!canteens.length) return res.status(404).json({ success: false, message: 'Canteen not found.' });
    const estimation = await calculateCanteenWaitTime(canteenId);
    return res.status(200).json({ success: true, canteenId, ...estimation });
  } catch (err) {
    console.error('Error calculating wait time:', err);
    return res.status(500).json({ success: false, message: 'Failed to calculate canteen waiting time.' });
  }
};

exports.createRazorpayOrder = async (req, res) => {
  try {
    const canteenId = Number(req.body.canteen_id);
    const paymentMethod = req.body.payment_method;
    if (!Number.isSafeInteger(canteenId) || canteenId <= 0 || !['UPI', 'ONLINE'].includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: 'A valid canteen and online payment method are required.' });
    }

    const { keyId, client } = getRazorpayClient();
    const [canteens] = await pool.query('SELECT canteen_name, status FROM canteens WHERE canteen_id = ?', [canteenId]);
    if (!canteens.length) return res.status(404).json({ success: false, message: 'Canteen not found.' });
    if (canteens[0].status !== 'Open') return res.status(409).json({ success: false, message: 'This canteen is closed.' });

    const priced = await loadPricedItems(pool, canteenId, req.body.items);
    const serializedItems = JSON.stringify(priced.items);

    // Check for an existing Pending attempt for this exact cart/method to avoid duplicate orders or charges
    const [pendingAttempts] = await pool.query(
      `SELECT * FROM payment_attempts
       WHERE student_id = ? AND canteen_id = ? AND payment_method = ?
         AND status = 'Pending' AND items_json = ? AND amount = ?
       ORDER BY attempt_id DESC LIMIT 1`,
      [req.user.id, canteenId, paymentMethod, serializedItems, priced.totalAmount]
    );

    if (pendingAttempts.length > 0) {
      const existing = pendingAttempts[0];
      try {
        const paymentsList = await client.orders.fetchPayments(existing.razorpay_order_id);
        const gatewayPayments = Array.isArray(paymentsList?.items) ? paymentsList.items : [];

        const capturedPayment = gatewayPayments.find(
          (p) => p.status === 'captured' && Number(p.amount) === priced.totalPaise && p.currency === 'INR'
        );
        if (capturedPayment) {
          const order = await placeOrderInDatabase({
            student_id: req.user.id,
            payment_attempt_id: existing.attempt_id,
            transaction_id: capturedPayment.id
          });
          return res.status(200).json({
            success: true,
            already_paid: true,
            message: 'Your previous payment for this cart was already captured. Order confirmed without duplicate charge.',
            order
          });
        }

        const inProgressPayment = gatewayPayments.find((p) => ['created', 'authorized'].includes(p.status));
        if (inProgressPayment) {
          return res.status(409).json({
            success: false,
            payment_status: 'Pending',
            razorpay_order_id: existing.razorpay_order_id,
            razorpay_payment_id: inProgressPayment.id,
            message: 'A payment for this cart is already pending confirmation with Razorpay. Please verify its status instead of paying again.'
          });
        }

        const hasOnlyFailedOrNone = gatewayPayments.every((p) => p.status === 'failed');
        if (hasOnlyFailedOrNone) {
          return res.status(200).json({
            success: true,
            reused: true,
            payment_attempt_id: existing.attempt_id,
            razorpay_order_id: existing.razorpay_order_id,
            amount: priced.totalAmount,
            amount_in_paise: priced.totalPaise,
            currency: 'INR',
            key_id: keyId
          });
        }
      } catch (lookupErr) {
        if (lookupErr?.statusCode === 401) {
          const formatted = formatRazorpayError(lookupErr, 'Razorpay authentication failed.');
          return res.status(formatted.status).json({ success: false, message: formatted.message });
        }
        // Mark stale/mismatched Razorpay order Cancelled so it isn't retried on future attempts
        if (lookupErr?.statusCode === 400) {
          await pool.query(
            "UPDATE payment_attempts SET status = 'Cancelled', failure_reason = 'Stale or mismatched Razorpay order ID' WHERE attempt_id = ? AND status = 'Pending' AND order_id IS NULL",
            [existing.attempt_id]
          );
        }
      }
    }

    const receipt = `cc_${req.user.id}_${Date.now()}`;
    const gatewayOrder = await client.orders.create({
      amount: priced.totalPaise,
      currency: 'INR',
      receipt,
      notes: { student_id: String(req.user.id), canteen_id: String(canteenId), payment_method: paymentMethod }
    });
    if (gatewayOrder.amount !== priced.totalPaise || gatewayOrder.currency !== 'INR') {
      throw new Error('Razorpay order amount or currency did not match the server total.');
    }

    const [insert] = await pool.query(
      `INSERT INTO payment_attempts
       (student_id, canteen_id, razorpay_order_id, payment_method, items_json, amount, status)
       VALUES (?, ?, ?, ?, ?, ?, 'Pending')`,
      [req.user.id, canteenId, gatewayOrder.id, paymentMethod, serializedItems, priced.totalAmount]
    );

    return res.status(201).json({
      success: true,
      reused: false,
      payment_attempt_id: insert.insertId,
      razorpay_order_id: gatewayOrder.id,
      amount: priced.totalAmount,
      amount_in_paise: priced.totalPaise,
      currency: 'INR',
      key_id: keyId
    });
  } catch (err) {
    console.error('Error creating Razorpay order:', err);
    const formatted = formatRazorpayError(err, 'Could not create a Razorpay order.');
    return res.status(err.status || formatted.status).json({ success: false, message: err.status ? err.message : formatted.message });
  }
};

async function placeOrderInDatabase({ student_id, canteen_id, items, payment_method, payment_status, transaction_id, payment_attempt_id }) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    let attempt = null;
    if (payment_attempt_id) {
      const [attempts] = await connection.query(
        'SELECT * FROM payment_attempts WHERE attempt_id = ? AND student_id = ? FOR UPDATE',
        [payment_attempt_id, student_id]
      );
      attempt = attempts[0];
      if (!attempt || attempt.status !== 'Pending') throw new Error('Payment attempt is missing, already used, or belongs to another student.');
      canteen_id = Number(attempt.canteen_id);
      items = JSON.parse(attempt.items_json);
      payment_method = attempt.payment_method;
      payment_status = 'Paid';
    }

    if (payment_method !== 'CASH' && !attempt) throw new Error('Online orders must have a verified payment attempt.');
    const [canteens] = await connection.query(
      'SELECT canteen_name, status FROM canteens WHERE canteen_id = ? FOR UPDATE',
      [canteen_id]
    );
    if (!canteens.length) throw new Error(`Canteen #${canteen_id} does not exist.`);
    if (canteens[0].status !== 'Open') throw new Error(`${canteens[0].canteen_name} is currently closed.`);

    const priced = await loadPricedItems(connection, canteen_id, items);
    if (attempt && Math.round(Number(attempt.amount) * 100) !== priced.totalPaise) {
      throw new Error('The server order amount no longer matches the menu total. Please restart checkout.');
    }

    const today = getBusinessDate();
    await connection.query(
      `INSERT INTO token_counters (canteen_id, current_token_number, token_date)
       VALUES (?, 0, ?) ON DUPLICATE KEY UPDATE counter_id = counter_id`,
      [canteen_id, today]
    );
    const [counters] = await connection.query(
      'SELECT current_token_number FROM token_counters WHERE canteen_id = ? AND token_date = ? FOR UPDATE',
      [canteen_id, today]
    );
    const tokenNumber = Number(counters[0]?.current_token_number || 0) + 1;
    const tokenCode = `C${canteen_id}-${String(tokenNumber).padStart(3, '0')}`;
    await connection.query(
      'UPDATE token_counters SET current_token_number = ? WHERE canteen_id = ? AND token_date = ?',
      [tokenNumber, canteen_id, today]
    );

    const waitInfo = await calculateCanteenWaitTime(canteen_id, priced.items, connection);
    const estimatedReadyTime = new Date(Date.now() + waitInfo.estimatedWaitMinutes * 60000);
    const [orderResult] = await connection.query(
      `INSERT INTO orders
       (student_id, canteen_id, token_number, token_code, token_date, total_amount, payment_method, payment_status, order_status, estimated_ready_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Order Placed', ?)`,
      [student_id, canteen_id, tokenNumber, tokenCode, today, priced.totalAmount, payment_method, payment_status, estimatedReadyTime]
    );
    const orderId = orderResult.insertId;

    for (const item of priced.items) {
      await connection.query(
        'INSERT INTO order_items (order_id, food_id, quantity, price) VALUES (?, ?, ?, ?)',
        [orderId, item.food_id, item.quantity, priced.byId.get(item.food_id).price]
      );
    }

    const transactionId = transaction_id || `CASH_${orderId}`;
    await connection.query(
      `INSERT INTO payments (order_id, transaction_id, amount, payment_status, payment_time)
       VALUES (?, ?, ?, ?, IF(? = 'Paid', NOW(), NULL))`,
      [orderId, transactionId, priced.totalAmount, payment_status, payment_status]
    );
    if (attempt) {
      await connection.query(
        `UPDATE payment_attempts SET status = 'Completed', order_id = ?, razorpay_payment_id = ? WHERE attempt_id = ?`,
        [orderId, transaction_id, attempt.attempt_id]
      );
    }

    await connection.commit();

    // Broadcast new order to canteen admin and queue update
    try {
      const [studRows] = await pool.query('SELECT name, usn, phone, email FROM students WHERE student_id = ?', [student_id]);
      const studentInfo = studRows[0] || {};
      notifyNewOrder(canteen_id, {
        orderId,
        tokenNumber,
        tokenCode,
        tokenDate: today,
        canteenId: canteen_id,
        canteenName: canteens[0].canteen_name,
        totalAmount: priced.totalAmount,
        paymentMethod: payment_method,
        paymentStatus: payment_status,
        orderStatus: 'Order Placed',
        orderTime: new Date().toISOString(),
        transactionId,
        student_name: studentInfo.name || 'Student',
        usn: studentInfo.usn || '',
        phone: studentInfo.phone || '',
        items: priced.items.map((i) => ({
          food_id: i.food_id,
          food_name: priced.byId.get(i.food_id)?.food_name || 'Food Item',
          quantity: i.quantity,
          price: priced.byId.get(i.food_id)?.price || 0
        })),
        queueInfo: {
          canteenId: canteen_id,
          ordersAhead: waitInfo.ordersAhead + 1,
          estimatedWaitMinutes: waitInfo.estimatedWaitMinutes
        }
      });
    } catch (sockErr) {
      console.warn('Socket broadcast warning on new order:', sockErr.message);
    }

    return {
      orderId,
      tokenNumber,
      tokenCode,
      tokenDate: today,
      canteenId: canteen_id,
      canteenName: canteens[0].canteen_name,
      totalAmount: priced.totalAmount,
      paymentMethod: payment_method,
      paymentStatus: payment_status,
      orderStatus: 'Order Placed',
      transactionId,
      estimatedWaitMinutes: waitInfo.estimatedWaitMinutes,
      estimatedReadyTime: estimatedReadyTime.toISOString()
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

exports.placeOrder = async (req, res) => {
  try {
    if (req.body.payment_method !== 'CASH') {
      return res.status(400).json({ success: false, message: 'UPI and online orders must be confirmed through Razorpay checkout.' });
    }
    const canteenId = Number(req.body.canteen_id);
    if (!Number.isSafeInteger(canteenId) || canteenId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid canteen ID.' });
    }
    const order = await placeOrderInDatabase({
      student_id: req.user.id,
      canteen_id: canteenId,
      items: req.body.items,
      payment_method: 'CASH',
      payment_status: 'Pending'
    });
    return res.status(201).json({ success: true, message: 'Cash order accepted. Token generated.', order });
  } catch (err) {
    console.error('Order placement error:', err);
    return res.status(400).json({ success: false, message: err.message || 'Failed to place order.' });
  }
};

exports.verifyAndPlaceRazorpayOrder = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ success: false, message: 'Missing Razorpay verification details.' });
    }
    const [attempts] = await pool.query(
      'SELECT * FROM payment_attempts WHERE razorpay_order_id = ? AND student_id = ?',
      [razorpay_order_id, req.user.id]
    );
    const attempt = attempts[0];
    if (!attempt) return res.status(404).json({ success: false, message: 'Payment attempt not found for this student.' });
    if (attempt.status === 'Completed' && attempt.order_id) {
      const [existingOrders] = await pool.query(
        'SELECT order_id, token_code, token_number, total_amount FROM orders WHERE order_id = ? AND student_id = ?',
        [attempt.order_id, req.user.id]
      );
      if (existingOrders.length) {
        return res.status(200).json({
          success: true,
          already_paid: true,
          message: 'This captured payment already has an order.',
          order: {
            orderId: existingOrders[0].order_id,
            tokenCode: existingOrders[0].token_code,
            tokenNumber: existingOrders[0].token_number,
            totalAmount: Number(existingOrders[0].total_amount)
          }
        });
      }
      return res.status(409).json({ success: false, message: 'This payment attempt has already been used.' });
    }

    const { keySecret, client } = getRazorpayClient();
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(`${attempt.razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');
    if (!timingSafeHexEqual(expectedSignature, razorpay_signature)) {
      return res.status(400).json({ success: false, payment_status: 'Failed', message: 'Razorpay signature verification failed.' });
    }

    const payment = await client.payments.fetch(razorpay_payment_id);
    const expectedPaise = Math.round(Number(attempt.amount) * 100);
    if (payment.order_id !== attempt.razorpay_order_id || Number(payment.amount) !== expectedPaise || payment.currency !== 'INR') {
      return res.status(400).json({ success: false, payment_status: 'Failed', message: 'The payment details do not match this order and amount.' });
    }
    if (payment.status === 'failed') {
      const reason = payment.error_description || 'Payment failed at Razorpay.';
      await pool.query(
        "UPDATE payment_attempts SET status = 'Failed', failure_reason = ?, razorpay_payment_id = ? WHERE attempt_id = ? AND status = 'Pending'",
        [reason.slice(0, 250), payment.id, attempt.attempt_id]
      );
      return res.status(400).json({
        success: false,
        payment_status: 'Failed',
        message: `${reason} No token has been generated.`
      });
    }
    if (payment.status !== 'captured') {
      return res.status(409).json({
        success: false,
        payment_status: 'Pending',
        razorpay_order_id: attempt.razorpay_order_id,
        razorpay_payment_id: payment.id,
        message: `Payment status is '${payment.status}' (not yet captured). Do not retry payment yet—check payment status shortly.`
      });
    }
    if (attempt.payment_method === 'UPI' && payment.method !== 'upi') {
      return res.status(400).json({ success: false, payment_status: 'Failed', message: 'The payment was not completed using UPI.' });
    }

    // Ensure attempt is eligible (Pending/Cancelled/Failed can be recovered if Razorpay actually captured it)
    if (attempt.status !== 'Pending') {
      await pool.query(
        "UPDATE payment_attempts SET status = 'Pending', failure_reason = NULL WHERE attempt_id = ? AND order_id IS NULL",
        [attempt.attempt_id]
      );
    }

    const order = await placeOrderInDatabase({
      student_id: req.user.id,
      payment_attempt_id: attempt.attempt_id,
      transaction_id: payment.id
    });
    return res.status(201).json({ success: true, message: 'Captured Razorpay payment verified. Order placed.', order });
  } catch (err) {
    console.error('Razorpay verification error:', err);
    const formatted = formatRazorpayError(err, 'Payment verification failed.');
    return res.status(err.status || formatted.status || 400).json({ success: false, message: err.status ? err.message : formatted.message });
  }
};

exports.updateRazorpayAttemptStatus = async (req, res) => {
  try {
    const { razorpay_order_id, status, reason } = req.body;
    if (!razorpay_order_id || !['Cancelled', 'Failed'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Valid razorpay_order_id and status (Cancelled or Failed) are required.' });
    }

    const [attempts] = await pool.query(
      'SELECT * FROM payment_attempts WHERE razorpay_order_id = ? AND student_id = ?',
      [razorpay_order_id, req.user.id]
    );
    const attempt = attempts[0];
    if (!attempt) {
      return res.status(404).json({ success: false, message: 'Payment attempt not found.' });
    }
    if (attempt.status === 'Completed' && attempt.order_id) {
      const [existingOrders] = await pool.query(
        'SELECT order_id, token_code, token_number, total_amount FROM orders WHERE order_id = ? AND student_id = ?',
        [attempt.order_id, req.user.id]
      );
      return res.status(200).json({
        success: true,
        already_paid: true,
        payment_status: 'Completed',
        order: existingOrders[0]
          ? {
              orderId: existingOrders[0].order_id,
              tokenCode: existingOrders[0].token_code,
              tokenNumber: existingOrders[0].token_number,
              totalAmount: Number(existingOrders[0].total_amount)
            }
          : null
      });
    }

    // Check Razorpay before marking Cancelled/Failed in case payment was actually captured
    try {
      const { client } = getRazorpayClient();
      const paymentsList = await client.orders.fetchPayments(razorpay_order_id);
      const gatewayPayments = Array.isArray(paymentsList?.items) ? paymentsList.items : [];
      const expectedPaise = Math.round(Number(attempt.amount) * 100);
      const captured = gatewayPayments.find(
        (p) => p.status === 'captured' && Number(p.amount) === expectedPaise && p.currency === 'INR'
      );
      if (captured) {
        const order = await placeOrderInDatabase({
          student_id: req.user.id,
          payment_attempt_id: attempt.attempt_id,
          transaction_id: captured.id
        });
        return res.status(200).json({
          success: true,
          already_paid: true,
          payment_status: 'Completed',
          message: 'Payment was already captured by Razorpay. Order placed without duplicate charge.',
          order
        });
      }
    } catch {
      // Proceed to mark local attempt Cancelled/Failed if gateway lookup is unavailable
    }

    const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 250) : null;
    await pool.query(
      "UPDATE payment_attempts SET status = ?, failure_reason = ? WHERE attempt_id = ? AND status = 'Pending' AND order_id IS NULL",
      [status, cleanReason, attempt.attempt_id]
    );

    return res.status(200).json({
      success: true,
      payment_status: status,
      message:
        status === 'Cancelled'
          ? 'Payment was cancelled. No charge was completed and no token was generated.'
          : cleanReason || 'Payment failed. No token was generated.'
    });
  } catch (err) {
    console.error('Error updating Razorpay attempt status:', err);
    return res.status(500).json({ success: false, message: 'Failed to update payment attempt status.' });
  }
};

exports.checkRazorpayOrderStatus = async (req, res) => {
  try {
    const { razorpayOrderId } = req.params;
    if (!razorpayOrderId) {
      return res.status(400).json({ success: false, message: 'Razorpay order ID is required.' });
    }

    const [attempts] = await pool.query(
      'SELECT * FROM payment_attempts WHERE razorpay_order_id = ? AND student_id = ?',
      [razorpayOrderId, req.user.id]
    );
    const attempt = attempts[0];
    if (!attempt) {
      return res.status(404).json({ success: false, message: 'Payment attempt not found for this student.' });
    }

    if (attempt.status === 'Completed' && attempt.order_id) {
      const [existingOrders] = await pool.query(
        'SELECT order_id, token_code, token_number, total_amount FROM orders WHERE order_id = ? AND student_id = ?',
        [attempt.order_id, req.user.id]
      );
      return res.status(200).json({
        success: true,
        payment_status: 'Completed',
        message: 'Payment already confirmed and order placed.',
        order: existingOrders[0]
          ? {
              orderId: existingOrders[0].order_id,
              tokenCode: existingOrders[0].token_code,
              tokenNumber: existingOrders[0].token_number,
              totalAmount: Number(existingOrders[0].total_amount)
            }
          : null
      });
    }

    const { client } = getRazorpayClient();
    const paymentsList = await client.orders.fetchPayments(razorpayOrderId);
    const gatewayPayments = Array.isArray(paymentsList?.items) ? paymentsList.items : [];
    const expectedPaise = Math.round(Number(attempt.amount) * 100);

    const captured = gatewayPayments.find(
      (p) => p.status === 'captured' && Number(p.amount) === expectedPaise && p.currency === 'INR'
    );
    if (captured) {
      if (attempt.status !== 'Pending') {
        await pool.query(
          "UPDATE payment_attempts SET status = 'Pending', failure_reason = NULL WHERE attempt_id = ? AND order_id IS NULL",
          [attempt.attempt_id]
        );
      }
      const order = await placeOrderInDatabase({
        student_id: req.user.id,
        payment_attempt_id: attempt.attempt_id,
        transaction_id: captured.id
      });
      return res.status(201).json({
        success: true,
        payment_status: 'Completed',
        message: 'Captured Razorpay payment confirmed. Order placed.',
        order
      });
    }

    const pendingPayment = gatewayPayments.find((p) => ['created', 'authorized'].includes(p.status));
    if (pendingPayment) {
      return res.status(200).json({
        success: false,
        payment_status: 'Pending',
        message: `Payment is still pending confirmation at Razorpay (status: ${pendingPayment.status}).`
      });
    }

    const failedPayment = gatewayPayments.find((p) => p.status === 'failed');
    if (failedPayment) {
      const reason = failedPayment.error_description || 'Payment failed at Razorpay.';
      await pool.query(
        "UPDATE payment_attempts SET status = 'Failed', failure_reason = ? WHERE attempt_id = ? AND order_id IS NULL",
        [reason.slice(0, 250), attempt.attempt_id]
      );
      return res.status(200).json({
        success: false,
        payment_status: 'Failed',
        message: `${reason} You may retry payment.`
      });
    }

    return res.status(200).json({
      success: false,
      payment_status: attempt.status,
      message: 'No completed payment found for this Razorpay order yet. You can safely retry payment.'
    });
  } catch (err) {
    console.error('Error checking Razorpay order status:', err);
    const formatted = formatRazorpayError(err, 'Could not verify payment status with Razorpay.');
    return res.status(err.status || formatted.status).json({ success: false, message: err.status ? err.message : formatted.message });
  }
};

exports.getOrderReceipt = async (req, res) => {
  try {
    const orderId = Number(req.params.orderId);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid order ID.' });
    }
    const [orders] = await pool.query(
      `SELECT o.order_id, o.student_id, o.token_number, o.token_code, o.token_date, o.total_amount,
              o.payment_method, o.payment_status, o.order_status, o.order_time, o.estimated_ready_time,
              s.name AS student_name, s.usn, s.email, s.phone,
              c.canteen_id, c.canteen_name, c.location AS canteen_location, c.opening_time, c.closing_time,
              p.transaction_id, p.payment_time
       FROM orders o
       JOIN students s ON o.student_id = s.student_id
       JOIN canteens c ON o.canteen_id = c.canteen_id
       LEFT JOIN payments p ON o.order_id = p.order_id
       WHERE o.order_id = ?`,
      [orderId]
    );
    if (!orders.length) return res.status(404).json({ success: false, message: 'Order not found.' });
    const order = orders[0];
    if (req.user.role !== 'student' || Number(req.user.id) !== Number(order.student_id)) {
      return res.status(403).json({ success: false, message: 'You can only view your own order receipt.' });
    }

    const [items] = await pool.query(
      `SELECT oi.order_item_id, oi.food_id, oi.quantity, oi.price,
              f.food_name, f.description, f.preparation_time, f.image
       FROM order_items oi JOIN food_items f ON f.food_id = oi.food_id
       WHERE oi.order_id = ?`,
      [orderId]
    );
    const prepMinutes = items.reduce((max, item) => Math.max(max, Number(item.preparation_time) || 0), 10);
    return res.status(200).json({
      success: true,
      receipt: {
        ...order,
        token_code: order.token_code || `C${order.canteen_id}-${String(order.token_number).padStart(3, '0')}`,
        estimated_prep_minutes: prepMinutes,
        items
      }
    });
  } catch (err) {
    console.error('Error fetching order receipt:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve order receipt.' });
  }
};

// Student Order History (Protected: Student only)
exports.getStudentOrderHistory = async (req, res) => {
  try {
    const studentId = req.user.id;
    if (!studentId) {
      return res.status(401).json({ success: false, message: 'Student ID not found in session.' });
    }

    // Query all orders placed by this student (preserves Collected, Completed, and all past orders)
    const [orders] = await pool.query(
      `SELECT o.order_id, o.token_number, o.token_code, o.token_date, o.total_amount,
              o.payment_method, o.payment_status, o.order_status, o.order_time, o.estimated_ready_time,
              c.canteen_id, c.canteen_name, c.location AS canteen_location, c.image AS canteen_image, c.waiting_time
       FROM orders o
       JOIN canteens c ON o.canteen_id = c.canteen_id
       WHERE o.student_id = ?
       ORDER BY o.order_id DESC`,
      [studentId]
    );

    if (orders.length > 0) {
      const orderIds = orders.map((o) => o.order_id);
      const [items] = await pool.query(
        `SELECT oi.order_id, oi.order_item_id, oi.food_id, oi.quantity, oi.price,
                COALESCE(f.food_name, 'Food Item') AS food_name, f.image AS food_image, f.preparation_time
         FROM order_items oi
         LEFT JOIN food_items f ON f.food_id = oi.food_id
         WHERE oi.order_id IN (?)`,
        [orderIds]
      );

      const itemsByOrderId = {};
      for (const item of items) {
        if (!itemsByOrderId[item.order_id]) itemsByOrderId[item.order_id] = [];
        itemsByOrderId[item.order_id].push(item);
      }

      for (const order of orders) {
        order.items = itemsByOrderId[order.order_id] || [];
        order.token_code = order.token_code || `C${order.canteen_id}-${String(order.token_number).padStart(3, '0')}`;
      }
    }

    return res.status(200).json({
      success: true,
      orders
    });
  } catch (err) {
    console.error('Error fetching student order history:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve order history.' });
  }
};

// ========================================================
// PHASE 4: CANTEEN ADMIN ORDER MANAGEMENT
// ========================================================

// Allowed status transitions enforced on backend
const ALLOWED_TRANSITIONS = {
  'Order Placed': ['Order Accepted', 'Preparing', 'Rejected'],
  'Order Accepted': ['Preparing', 'Rejected'],
  'Preparing': ['Ready for Pickup', 'Rejected'],
  'Ready for Pickup': ['Collected'],
  'Collected': [],
  'Rejected': []
};

// 1. GET ADMIN ORDERS (Derived strictly from req.user.canteen_id)
exports.getAdminOrders = async (req, res) => {
  try {
    const canteenId = Number(req.user.canteen_id);
    if (!canteenId) {
      return res.status(403).json({ success: false, message: 'Admin not assigned to any canteen.' });
    }

    const { status, date } = req.query;
    let query = `
      SELECT o.order_id, o.token_number, o.token_code, o.token_date, o.total_amount,
             o.payment_method, o.payment_status, o.order_status, o.order_time, o.estimated_ready_time,
             s.name AS student_name, s.usn, s.phone, s.email,
             p.transaction_id, p.payment_time
      FROM orders o
      JOIN students s ON o.student_id = s.student_id
      LEFT JOIN payments p ON o.order_id = p.order_id
      WHERE o.canteen_id = ?
    `;
    const params = [canteenId];

    if (status && status !== 'All') {
      if (status === 'Active' || status === 'Active Queue') {
        query += " AND o.order_status IN ('Order Placed', 'Order Accepted', 'Preparing', 'Ready for Pickup')";
      } else {
        query += ' AND o.order_status = ?';
        params.push(status);
      }
    }

    if (date) {
      query += ' AND o.token_date = ?';
      params.push(date);
    } else {
      query += ' AND o.token_date = ?';
      params.push(getBusinessDate());
    }

    query += ' ORDER BY o.order_id DESC';

    const [orders] = await pool.query(query, params);

    if (orders.length > 0) {
      const orderIds = orders.map((o) => o.order_id);
      const [items] = await pool.query(
        `SELECT oi.order_id, oi.order_item_id, oi.food_id, oi.quantity, oi.price,
                f.food_name, f.preparation_time
         FROM order_items oi
         JOIN food_items f ON f.food_id = oi.food_id
         WHERE oi.order_id IN (?)`,
        [orderIds]
      );

      const itemsByOrderId = {};
      for (const item of items) {
        if (!itemsByOrderId[item.order_id]) itemsByOrderId[item.order_id] = [];
        itemsByOrderId[item.order_id].push(item);
      }

      for (const order of orders) {
        order.items = itemsByOrderId[order.order_id] || [];
        order.token_code = order.token_code || `C${canteenId}-${String(order.token_number).padStart(3, '0')}`;
      }
    }

    return res.status(200).json({
      success: true,
      canteenId,
      orders
    });
  } catch (err) {
    console.error('Error fetching admin orders:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve admin orders.' });
  }
};

// 2. GET ADMIN DASHBOARD STATS (Derived strictly from req.user.canteen_id)
exports.getAdminDashboardStats = async (req, res) => {
  try {
    const canteenId = Number(req.user.canteen_id);
    if (!canteenId) {
      return res.status(403).json({ success: false, message: 'Admin not assigned to any canteen.' });
    }

    const today = getBusinessDate();

    const [counts] = await pool.query(
      `SELECT 
         COUNT(*) AS total_today,
         SUM(CASE WHEN order_status = 'Order Placed' THEN 1 ELSE 0 END) AS pending_count,
         SUM(CASE WHEN order_status IN ('Order Accepted', 'Preparing') THEN 1 ELSE 0 END) AS preparing_count,
         SUM(CASE WHEN order_status = 'Ready for Pickup' THEN 1 ELSE 0 END) AS ready_count,
         SUM(CASE WHEN order_status = 'Collected' THEN 1 ELSE 0 END) AS completed_count,
         SUM(CASE WHEN order_status = 'Rejected' THEN 1 ELSE 0 END) AS rejected_count,
         SUM(CASE WHEN payment_status = 'Paid' THEN total_amount ELSE 0 END) AS total_sales,
         SUM(CASE WHEN order_status IN ('Order Placed', 'Order Accepted', 'Preparing') THEN 1 ELSE 0 END) AS current_queue
       FROM orders
       WHERE canteen_id = ? AND token_date = ?`,
      [canteenId, today]
    );

    const stats = counts[0] || {};
    const waitInfo = await calculateCanteenWaitTime(canteenId, []);

    return res.status(200).json({
      success: true,
      canteenId,
      stats: {
        totalToday: Number(stats.total_today) || 0,
        pending: Number(stats.pending_count) || 0,
        preparing: Number(stats.preparing_count) || 0,
        ready: Number(stats.ready_count) || 0,
        completed: Number(stats.completed_count) || 0,
        rejected: Number(stats.rejected_count) || 0,
        totalSales: Number(stats.total_sales) || 0,
        currentQueue: Number(stats.current_queue) || 0,
        estimatedWaitMinutes: waitInfo.estimatedWaitMinutes
      }
    });
  } catch (err) {
    console.error('Error fetching admin dashboard stats:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve admin dashboard stats.' });
  }
};

// 3. UPDATE ORDER STATUS (Enforces allowed transitions & socket notification)
exports.updateOrderStatus = async (req, res) => {
  try {
    const canteenId = Number(req.user.canteen_id);
    const orderId = Number(req.params.orderId);
    const { status, payment_status } = req.body;

    if (!orderId || !status) {
      return res.status(400).json({ success: false, message: 'Order ID and target status are required.' });
    }

    const [orders] = await pool.query(
      `SELECT o.*, s.name AS student_name, s.email, s.phone 
       FROM orders o 
       JOIN students s ON o.student_id = s.student_id 
       WHERE o.order_id = ?`,
      [orderId]
    );

    if (orders.length === 0) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    const order = orders[0];

    // Enforce canteen ownership
    if (Number(order.canteen_id) !== canteenId) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: You are only authorized to manage Canteen #${canteenId}. This order belongs to Canteen #${order.canteen_id}.`
      });
    }

    // Enforce allowed state transitions
    const currentStatus = order.order_status;
    const allowedNext = ALLOWED_TRANSITIONS[currentStatus] || [];

    if (!allowedNext.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status transition: Cannot transition from '${currentStatus}' to '${status}'. Allowed transitions: ${allowedNext.length ? allowedNext.join(', ') : 'None (Terminal state)'}.`
      });
    }

    // Only a cash payment can be confirmed by canteen staff, and only at pickup.
    // Online payments are marked paid exclusively by the verified gateway flow.
    let newPaymentStatus = order.payment_status;
    if (payment_status !== undefined && payment_status !== null && payment_status !== 'Paid') {
      return res.status(400).json({ success: false, message: 'Invalid payment status update.' });
    }
    if (payment_status === 'Paid' && (order.payment_method !== 'CASH' || status !== 'Collected')) {
      return res.status(400).json({ success: false, message: 'Only cash payments can be confirmed as paid when the order is collected.' });
    }
    if (status === 'Collected' && order.payment_method === 'CASH') {
      newPaymentStatus = 'Paid';
    }
    if (status === 'Collected' && order.payment_method !== 'CASH' && order.payment_status !== 'Paid') {
      return res.status(409).json({ success: false, message: 'Online payment must be confirmed by the payment gateway before collection.' });
    }

    // Update order in database
    await pool.query(
      'UPDATE orders SET order_status = ?, payment_status = ? WHERE order_id = ?',
      [status, newPaymentStatus, orderId]
    );

    if (newPaymentStatus === 'Paid' && order.payment_status !== 'Paid') {
      await pool.query(
        'UPDATE payments SET payment_status = ?, payment_time = NOW() WHERE order_id = ?',
        ['Paid', orderId]
      );
    }

    // Format exact student notification message
    let message = '';
    if (status === 'Ready for Pickup') {
      // EXACT requirement from prompt:
      message = 'Your food is ready! Please visit your selected canteen and show your token at the counter.';
    } else if (status === 'Order Accepted') {
      message = 'Order Accepted! Your order has been confirmed by the canteen counter and is queued for preparation.';
    } else if (status === 'Preparing') {
      message = 'Your food is now being prepared in the kitchen.';
    } else if (status === 'Collected') {
      message = 'Order collected! Enjoy your meal.';
    } else if (status === 'Rejected') {
      message = 'Your order was rejected by the canteen. Any paid amount will be refunded.';
    }

    // Compute updated waiting estimates
    const waitInfo = await calculateCanteenWaitTime(canteenId, []);

    // Broadcast real-time Socket.IO event
    try {
      notifyOrderStatus(orderId, canteenId, {
        order_status: status,
        payment_status: newPaymentStatus,
        message,
        student_id: order.student_id,
        estimated_ready_time: order.estimated_ready_time,
        queueInfo: {
          canteenId,
          ordersAhead: waitInfo.ordersAhead,
          estimatedWaitMinutes: waitInfo.estimatedWaitMinutes
        }
      });
    } catch (sockErr) {
      console.warn('Socket notification error on status update:', sockErr.message);
    }

    return res.status(200).json({
      success: true,
      message: `Order #${orderId} status updated to '${status}'.`,
      order: {
        order_id: orderId,
        order_status: status,
        payment_status: newPaymentStatus,
        message
      }
    });
  } catch (err) {
    console.error('Error updating order status:', err);
    return res.status(500).json({ success: false, message: 'Failed to update order status.' });
  }
};
