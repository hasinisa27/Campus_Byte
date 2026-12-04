const { pool } = require('../config/db');

function validateFoodImage(value) {
  if (value === undefined || value === null || value === '') return { valid: true };
  if (typeof value !== 'string') return { valid: false };
  const dataUrlMatch = value.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)$/i);
  if (dataUrlMatch) {
    const encoded = dataUrlMatch[2];
    const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
    const bytes = Math.floor((encoded.length * 3) / 4) - padding;
    return { valid: bytes <= 2 * 1024 * 1024, tooLarge: bytes > 2 * 1024 * 1024 };
  }
  try {
    return { valid: ['http:', 'https:'].includes(new URL(value).protocol) };
  } catch {
    return { valid: false };
  }
}

// 1. GET ALL CANTEENS (Public / Student view)
exports.getAllCanteens = async (req, res) => {
  try {
    const [canteens] = await pool.query(`
      SELECT c.canteen_id, c.canteen_name, c.location, c.opening_time, c.closing_time, c.status, 
             c.location_image, c.image, c.waiting_time,
             COUNT(CASE WHEN f.is_deleted = FALSE OR f.is_deleted IS NULL THEN f.food_id ELSE NULL END) AS total_items
      FROM canteens c
      LEFT JOIN food_items f ON c.canteen_id = f.canteen_id
      GROUP BY c.canteen_id
      ORDER BY c.canteen_id ASC
    `);

    res.status(200).json({
      success: true,
      canteens
    });
  } catch (err) {
    console.error('Error fetching canteens:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve canteens'
    });
  }
};

// 2. GET SINGLE CANTEEN WITH MENU ITEMS (Public / Student view)
exports.getCanteenById = async (req, res) => {
  try {
    const canteenId = Number(req.params.id);

    const [canteens] = await pool.query(
      'SELECT canteen_id, canteen_name, location, opening_time, closing_time, status, location_image, image, waiting_time FROM canteens WHERE canteen_id = ?',
      [canteenId]
    );

    if (canteens.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Canteen not found'
      });
    }

    const [items] = await pool.query(
      'SELECT food_id, canteen_id, food_name, description, price, image, availability, preparation_time FROM food_items WHERE canteen_id = ? AND (is_deleted = FALSE OR is_deleted IS NULL) ORDER BY food_id ASC',
      [canteenId]
    );

    res.status(200).json({
      success: true,
      canteen: canteens[0],
      items
    });
  } catch (err) {
    console.error('Error fetching canteen details:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve canteen details'
    });
  }
};

// 3. ADMIN VIEW OF ASSIGNED CANTEEN (Protected: Admin + Assigned Canteen Only)
exports.getAdminCanteenDetails = async (req, res) => {
  try {
    const canteenId = Number(req.params.id);

    // Double check authorization (also covered by middleware)
    if (Number(req.user.canteen_id) !== canteenId) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: Admin is assigned to Canteen #${req.user.canteen_id}, not Canteen #${canteenId}.`
      });
    }

    const [canteens] = await pool.query(
      'SELECT canteen_id, canteen_name, location, opening_time, closing_time, status, location_image, image, waiting_time FROM canteens WHERE canteen_id = ?',
      [canteenId]
    );

    if (canteens.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Canteen not found'
      });
    }

    const [items] = await pool.query(
      'SELECT food_id, canteen_id, food_name, description, price, image, availability, preparation_time FROM food_items WHERE canteen_id = ? AND (is_deleted = FALSE OR is_deleted IS NULL) ORDER BY food_id ASC',
      [canteenId]
    );

    res.status(200).json({
      success: true,
      authorized: true,
      admin: {
        admin_id: req.user.id,
        name: req.user.name,
        email: req.user.email,
        assigned_canteen_id: req.user.canteen_id
      },
      canteen: canteens[0],
      items
    });
  } catch (err) {
    console.error('Error fetching admin canteen view:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve admin canteen data'
    });
  }
};

// 4. UPDATE CANTEEN STATUS (Protected: Admin + Assigned Canteen Only)
exports.updateCanteenStatus = async (req, res) => {
  try {
    const canteenId = Number(req.params.id);
    const { status } = req.body;

    if (!['Open', 'Closed'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status value. Must be 'Open' or 'Closed'."
      });
    }

    await pool.query(
      'UPDATE canteens SET status = ? WHERE canteen_id = ?',
      [status, canteenId]
    );

    res.status(200).json({
      success: true,
      message: `Canteen #${canteenId} status updated to ${status}.`,
      status
    });
  } catch (err) {
    console.error('Error updating canteen status:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to update canteen status'
    });
  }
};

// 5. UPDATE / REPLACE CANTEEN LOCATION IMAGE (Protected: Admin + Assigned Canteen Only)
exports.updateCanteenLocationImage = async (req, res) => {
  try {
    const canteenId = Number(req.params.id);
    const { location_image } = req.body;

    const imageValue = typeof location_image === 'string' ? location_image.trim() : '';
    const dataUrlMatch = imageValue.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)$/i);
    let isAllowedUrl = false;

    if (!dataUrlMatch) {
      try {
        const parsedUrl = new URL(imageValue);
        isAllowedUrl = ['http:', 'https:'].includes(parsedUrl.protocol);
      } catch {
        isAllowedUrl = false;
      }
    }

    if (!dataUrlMatch && !isAllowedUrl) {
      return res.status(400).json({
        success: false,
        message: 'Provide an HTTPS/HTTP image URL or a PNG, JPEG, or WebP image.'
      });
    }

    if (dataUrlMatch) {
      const encodedImage = dataUrlMatch[2];
      const padding = encodedImage.endsWith('==') ? 2 : encodedImage.endsWith('=') ? 1 : 0;
      const imageBytes = Math.floor((encodedImage.length * 3) / 4) - padding;
      if (imageBytes > 2 * 1024 * 1024) {
        return res.status(413).json({
          success: false,
          message: 'Image must be 2 MB or smaller.'
        });
      }
    }

    await pool.query(
      'UPDATE canteens SET location_image = ? WHERE canteen_id = ?',
      [imageValue, canteenId]
    );

    res.status(200).json({
      success: true,
      message: `Location image for Canteen #${canteenId} updated successfully.`,
      canteen_id: canteenId,
      location_image: imageValue
    });
  } catch (err) {
    console.error('Error updating canteen location image:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to update canteen location image'
    });
  }
};

// ========================================================
// PHASE 4: CANTEEN MENU MANAGEMENT (OWNERSHIP ENFORCED)
// ========================================================

// 6. GET ADMIN MENU ITEMS (Strictly for req.user.canteen_id)
exports.getAdminMenu = async (req, res) => {
  try {
    const canteenId = Number(req.user.canteen_id);
    if (!canteenId) {
      return res.status(403).json({ success: false, message: 'Admin not assigned to any canteen.' });
    }

    const [items] = await pool.query(
      'SELECT food_id, canteen_id, food_name, description, price, image, availability, preparation_time FROM food_items WHERE canteen_id = ? AND (is_deleted = FALSE OR is_deleted IS NULL) ORDER BY food_id ASC',
      [canteenId]
    );

    res.status(200).json({
      success: true,
      canteen_id: canteenId,
      items
    });
  } catch (err) {
    console.error('Error fetching admin menu:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve menu items.' });
  }
};

// 7. ADD NEW FOOD ITEM (Strictly assigned to req.user.canteen_id)
exports.addFoodItem = async (req, res) => {
  try {
    const canteenId = Number(req.user.canteen_id);
    if (!canteenId) {
      return res.status(403).json({ success: false, message: 'Admin not assigned to any canteen.' });
    }

    const { food_name, description, price, image, availability, preparation_time } = req.body;

    const imageCheck = validateFoodImage(image);
    if (!imageCheck.valid) {
      return res.status(imageCheck.tooLarge ? 413 : 400).json({ success: false, message: imageCheck.tooLarge ? 'Food image must be 2 MB or smaller.' : 'Provide an HTTP/HTTPS image URL or a PNG, JPEG, or WebP image.' });
    }

    if (!food_name || food_name.trim() === '') {
      return res.status(400).json({ success: false, message: 'Food item name is required.' });
    }

    const numPrice = Number(price);
    if (isNaN(numPrice) || numPrice < 0) {
      return res.status(400).json({ success: false, message: 'Price must be a valid non-negative number.' });
    }

    const prepTime = Number(preparation_time) > 0 ? Number(preparation_time) : 10;
    const isAvailable = availability !== undefined ? (availability ? 1 : 0) : 1;
    const defaultImage = image && image.trim() !== '' ? image.trim() : null;

    const [result] = await pool.query(
      'INSERT INTO food_items (canteen_id, food_name, description, price, image, availability, preparation_time, is_deleted) VALUES (?, ?, ?, ?, ?, ?, ?, FALSE)',
      [canteenId, food_name.trim(), description ? description.trim() : null, numPrice, defaultImage, isAvailable, prepTime]
    );

    res.status(201).json({
      success: true,
      message: 'Food item added successfully.',
      item: {
        food_id: result.insertId,
        canteen_id: canteenId,
        food_name: food_name.trim(),
        description: description ? description.trim() : null,
        price: numPrice,
        image: defaultImage,
        availability: Boolean(isAvailable),
        preparation_time: prepTime
      }
    });
  } catch (err) {
    console.error('Error adding food item:', err);
    res.status(500).json({ success: false, message: 'Failed to add food item.' });
  }
};

// 8. UPDATE FOOD ITEM (Enforce canteen ownership)
exports.updateFoodItem = async (req, res) => {
  try {
    const canteenId = Number(req.user.canteen_id);
    const foodId = Number(req.params.foodId);

    if (!foodId) {
      return res.status(400).json({ success: false, message: 'Invalid food item ID.' });
    }

    const [existing] = await pool.query(
      'SELECT * FROM food_items WHERE food_id = ? AND (is_deleted = FALSE OR is_deleted IS NULL)',
      [foodId]
    );

    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Food item not found.' });
    }

    // Ownership check
    if (Number(existing[0].canteen_id) !== canteenId) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You can only edit food items belonging to your assigned canteen.'
      });
    }

    const { food_name, description, price, image, availability, preparation_time } = req.body;
    const imageCheck = validateFoodImage(image);
    if (!imageCheck.valid) {
      return res.status(imageCheck.tooLarge ? 413 : 400).json({ success: false, message: imageCheck.tooLarge ? 'Food image must be 2 MB or smaller.' : 'Provide an HTTP/HTTPS image URL or a PNG, JPEG, or WebP image.' });
    }
    const updatedName = food_name !== undefined ? food_name.trim() : existing[0].food_name;
    const updatedDesc = description !== undefined ? description.trim() : existing[0].description;
    const updatedPrice = price !== undefined ? Number(price) : Number(existing[0].price);
    const updatedPrepTime = preparation_time !== undefined ? Number(preparation_time) : existing[0].preparation_time;
    const updatedAvail = availability !== undefined ? (availability ? 1 : 0) : existing[0].availability;
    const updatedImage = image !== undefined && image.trim() !== '' ? image.trim() : existing[0].image;

    if (isNaN(updatedPrice) || updatedPrice < 0) {
      return res.status(400).json({ success: false, message: 'Price must be a valid non-negative number.' });
    }

    await pool.query(
      'UPDATE food_items SET food_name = ?, description = ?, price = ?, image = ?, availability = ?, preparation_time = ? WHERE food_id = ?',
      [updatedName, updatedDesc, updatedPrice, updatedImage, updatedAvail, updatedPrepTime, foodId]
    );

    res.status(200).json({
      success: true,
      message: 'Food item updated successfully.',
      item: {
        food_id: foodId,
        canteen_id: canteenId,
        food_name: updatedName,
        description: updatedDesc,
        price: updatedPrice,
        image: updatedImage,
        availability: Boolean(updatedAvail),
        preparation_time: updatedPrepTime
      }
    });
  } catch (err) {
    console.error('Error updating food item:', err);
    res.status(500).json({ success: false, message: 'Failed to update food item.' });
  }
};

// 9. TOGGLE FOOD ITEM AVAILABILITY (Enforce canteen ownership)
exports.toggleFoodAvailability = async (req, res) => {
  try {
    const canteenId = Number(req.user.canteen_id);
    const foodId = Number(req.params.foodId);

    const [existing] = await pool.query(
      'SELECT * FROM food_items WHERE food_id = ? AND (is_deleted = FALSE OR is_deleted IS NULL)',
      [foodId]
    );

    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Food item not found.' });
    }

    if (Number(existing[0].canteen_id) !== canteenId) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You can only modify food items belonging to your assigned canteen.'
      });
    }

    const newAvailability = existing[0].availability ? 0 : 1;
    await pool.query('UPDATE food_items SET availability = ? WHERE food_id = ?', [newAvailability, foodId]);

    res.status(200).json({
      success: true,
      message: `Availability updated to ${newAvailability ? 'Available' : 'Unavailable'}.`,
      availability: Boolean(newAvailability)
    });
  } catch (err) {
    console.error('Error toggling availability:', err);
    res.status(500).json({ success: false, message: 'Failed to toggle food availability.' });
  }
};

// 10. DELETE FOOD ITEM (Protects historical order records and receipts)
exports.deleteFoodItem = async (req, res) => {
  try {
    const canteenId = Number(req.user.canteen_id);
    const foodId = Number(req.params.foodId);

    const [existing] = await pool.query(
      'SELECT * FROM food_items WHERE food_id = ? AND (is_deleted = FALSE OR is_deleted IS NULL)',
      [foodId]
    );

    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Food item not found.' });
    }

    if (Number(existing[0].canteen_id) !== canteenId) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You can only delete food items belonging to your assigned canteen.'
      });
    }

    // Protect historical order records: soft delete marks is_deleted = TRUE and availability = FALSE
    const [orderedCount] = await pool.query(
      'SELECT COUNT(*) AS count FROM order_items WHERE food_id = ?',
      [foodId]
    );

    await pool.query(
      'UPDATE food_items SET is_deleted = TRUE, availability = FALSE WHERE food_id = ?',
      [foodId]
    );

    res.status(200).json({
      success: true,
      message: 'Food item removed from active menu. Past order history and receipts remain safely preserved.',
      historicalPreserved: orderedCount[0].count > 0
    });
  } catch (err) {
    console.error('Error deleting food item:', err);
    res.status(500).json({ success: false, message: 'Failed to delete food item.' });
  }
};

// ========================================================
// PHASE 4: CANTEEN REPORTS (SCOPED TO ASSIGNED CANTEEN)
// ========================================================

// 11. GET CANTEEN REPORTS
exports.getAdminReports = async (req, res) => {
  try {
    const canteenId = Number(req.user.canteen_id);
    if (!canteenId) {
      return res.status(403).json({ success: false, message: 'Admin not assigned to any canteen.' });
    }

    // 1. Daily Orders & Sales (today)
    const [dailyRes] = await pool.query(
      `SELECT COUNT(*) AS daily_orders, 
              COALESCE(SUM(CASE WHEN payment_status = 'Paid' THEN total_amount ELSE 0 END), 0) AS daily_sales
       FROM orders 
       WHERE canteen_id = ? AND token_date = CURDATE() AND order_status != 'Rejected'`,
      [canteenId]
    );

    // 2. Weekly Orders & Sales (past 7 days)
    const [weeklyRes] = await pool.query(
      `SELECT COUNT(*) AS weekly_orders,
              COALESCE(SUM(CASE WHEN payment_status = 'Paid' THEN total_amount ELSE 0 END), 0) AS weekly_sales
       FROM orders 
       WHERE canteen_id = ? AND token_date >= DATE_SUB(CURDATE(), INTERVAL 7 DAY) AND order_status != 'Rejected'`,
      [canteenId]
    );

    // 3. Monthly Sales (current calendar month)
    const [monthlyRes] = await pool.query(
      `SELECT COUNT(*) AS monthly_orders,
              COALESCE(SUM(total_amount), 0) AS monthly_sales
       FROM orders 
       WHERE canteen_id = ? 
         AND MONTH(token_date) = MONTH(CURDATE()) 
         AND YEAR(token_date) = YEAR(CURDATE())
         AND payment_status = 'Paid'`,
      [canteenId]
    );

    // 4. Most Ordered Items (top 5 items)
    const [mostOrdered] = await pool.query(
      `SELECT f.food_id, f.food_name, f.price,
              SUM(oi.quantity) AS total_ordered_quantity,
              SUM(oi.quantity * oi.price) AS total_item_revenue
       FROM order_items oi
       JOIN food_items f ON oi.food_id = f.food_id
       JOIN orders o ON oi.order_id = o.order_id
       WHERE o.canteen_id = ? AND o.order_status != 'Rejected'
       GROUP BY f.food_id, f.food_name, f.price
       ORDER BY total_ordered_quantity DESC
       LIMIT 5`,
      [canteenId]
    );

    // 5. Total Completed Orders
    const [completedRes] = await pool.query(
      `SELECT COUNT(*) AS total_completed 
       FROM orders 
       WHERE canteen_id = ? AND order_status = 'Collected'`,
      [canteenId]
    );

    // 6. Orders by Status Breakdown
    const [statusBreakdown] = await pool.query(
      `SELECT order_status, COUNT(*) AS count
       FROM orders
       WHERE canteen_id = ?
       GROUP BY order_status`,
      [canteenId]
    );

    res.status(200).json({
      success: true,
      canteenId,
      reports: {
        dailyOrders: Number(dailyRes[0]?.daily_orders) || 0,
        dailySales: Number(dailyRes[0]?.daily_sales) || 0,
        weeklyOrders: Number(weeklyRes[0]?.weekly_orders) || 0,
        weeklySales: Number(weeklyRes[0]?.weekly_sales) || 0,
        monthlySales: Number(monthlyRes[0]?.monthly_sales) || 0,
        monthlyOrders: Number(monthlyRes[0]?.monthly_orders) || 0,
        totalCompletedOrders: Number(completedRes[0]?.total_completed) || 0,
        mostOrderedItems: mostOrdered.map((item) => ({
          food_id: item.food_id,
          food_name: item.food_name,
          price: Number(item.price),
          total_ordered_quantity: Number(item.total_ordered_quantity),
          total_item_revenue: Number(item.total_item_revenue)
        })),
        statusBreakdown: statusBreakdown.reduce((acc, row) => {
          acc[row.order_status] = row.count;
          return acc;
        }, {})
      }
    });
  } catch (err) {
    console.error('Error fetching admin reports:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve canteen reports.' });
  }
};
