-- ========================================================
-- College Canteen – Smart Food Ordering System
-- Database Schema: schema.sql (Phase 1 & 2)
-- ========================================================

CREATE DATABASE IF NOT EXISTS collegecanteen;
USE collegecanteen;

-- 1. CANTEENS TABLE
CREATE TABLE IF NOT EXISTS canteens (
    canteen_id INT AUTO_INCREMENT PRIMARY KEY,
    canteen_name VARCHAR(100) NOT NULL,
    location VARCHAR(255),
    opening_time TIME NOT NULL,
    closing_time TIME NOT NULL,
    status ENUM('Open','Closed') DEFAULT 'Open',
    image VARCHAR(255) DEFAULT '/images/canteen_default.jpg',
    location_image LONGTEXT,
    waiting_time INT DEFAULT 15
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. STUDENTS TABLE
CREATE TABLE IF NOT EXISTS students (
    student_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    usn VARCHAR(30) NOT NULL UNIQUE,
    email VARCHAR(120) NOT NULL UNIQUE,
    phone VARCHAR(15) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. ADMINS TABLE
CREATE TABLE IF NOT EXISTS admins (
    admin_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    canteen_id INT NOT NULL,
    role ENUM('admin') DEFAULT 'admin',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (canteen_id) REFERENCES canteens(canteen_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 4. FOOD ITEMS TABLE
CREATE TABLE IF NOT EXISTS food_items (
    food_id INT AUTO_INCREMENT PRIMARY KEY,
    canteen_id INT NOT NULL,
    food_name VARCHAR(100) NOT NULL,
    description TEXT,
    price DECIMAL(10,2) NOT NULL,
    image LONGTEXT,
    availability BOOLEAN DEFAULT TRUE,
    preparation_time INT DEFAULT 10,
    is_deleted BOOLEAN DEFAULT FALSE,
    FOREIGN KEY (canteen_id) REFERENCES canteens(canteen_id) ON DELETE CASCADE,
    CHECK (price >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 5. ORDERS TABLE
CREATE TABLE IF NOT EXISTS orders (
    order_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    student_id INT NOT NULL,
    canteen_id INT NOT NULL,
    token_number INT NOT NULL,
    token_code VARCHAR(20) NOT NULL,
    token_date DATE NOT NULL,
    total_amount DECIMAL(10,2) NOT NULL,
    payment_method ENUM('UPI','ONLINE','CASH') NOT NULL,
    payment_status ENUM('Pending','Paid','Failed') DEFAULT 'Pending',
    order_status ENUM('Order Placed','Order Accepted','Preparing','Ready for Pickup','Collected','Rejected') DEFAULT 'Order Placed',
    order_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    estimated_ready_time DATETIME,
    FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE RESTRICT,
    FOREIGN KEY (canteen_id) REFERENCES canteens(canteen_id) ON DELETE RESTRICT,
    UNIQUE KEY unique_daily_token (canteen_id, token_date, token_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 6. ORDER ITEMS TABLE
CREATE TABLE IF NOT EXISTS order_items (
    order_item_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    food_id INT NOT NULL,
    quantity INT NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE,
    FOREIGN KEY (food_id) REFERENCES food_items(food_id) ON DELETE RESTRICT,
    CHECK (quantity > 0),
    CHECK (price >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 7. PAYMENTS TABLE
CREATE TABLE IF NOT EXISTS payments (
    payment_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    transaction_id VARCHAR(150) UNIQUE,
    amount DECIMAL(10,2) NOT NULL,
    payment_status ENUM('Pending','Paid','Failed') DEFAULT 'Pending',
    payment_time DATETIME,
    FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 8. PAYMENT ATTEMPTS TABLE (Razorpay orders awaiting server verification)
CREATE TABLE IF NOT EXISTS payment_attempts (
    attempt_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    student_id INT NOT NULL,
    canteen_id INT NOT NULL,
    razorpay_order_id VARCHAR(100) NOT NULL UNIQUE,
    payment_method ENUM('UPI','ONLINE') NOT NULL,
    items_json LONGTEXT NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    status ENUM('Pending','Completed','Failed','Cancelled') NOT NULL DEFAULT 'Pending',
    failure_reason VARCHAR(255) NULL,
    order_id BIGINT UNIQUE,
    razorpay_payment_id VARCHAR(100) UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
    FOREIGN KEY (canteen_id) REFERENCES canteens(canteen_id) ON DELETE CASCADE,
    FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 9. TOKEN COUNTERS TABLE

CREATE TABLE IF NOT EXISTS token_counters (
    counter_id INT AUTO_INCREMENT PRIMARY KEY,
    canteen_id INT NOT NULL,
    current_token_number INT DEFAULT 0,
    token_date DATE NOT NULL,
    FOREIGN KEY (canteen_id) REFERENCES canteens(canteen_id) ON DELETE CASCADE,
    UNIQUE KEY unique_canteen_date (canteen_id, token_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- INDEXES FOR FASTER LOOKUP (safely created)
SET @exist := (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'orders' AND index_name = 'idx_orders_student');
SET @sqlstmt := IF(@exist > 0, 'SELECT "idx_orders_student exists"', 'CREATE INDEX idx_orders_student ON orders(student_id)');
PREPARE stmt FROM @sqlstmt; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exist := (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'orders' AND index_name = 'idx_orders_canteen_status');
SET @sqlstmt := IF(@exist > 0, 'SELECT "idx_orders_canteen_status exists"', 'CREATE INDEX idx_orders_canteen_status ON orders(canteen_id, order_status)');
PREPARE stmt FROM @sqlstmt; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exist := (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'food_items' AND index_name = 'idx_food_canteen');
SET @sqlstmt := IF(@exist > 0, 'SELECT "idx_food_canteen exists"', 'CREATE INDEX idx_food_canteen ON food_items(canteen_id)');
PREPARE stmt FROM @sqlstmt; EXECUTE stmt; DEALLOCATE PREPARE stmt;
