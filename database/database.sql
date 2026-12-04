CREATE DATABASE collegecanteen;
USE collegecanteen;

-- 1. CANTEENS TABLE
CREATE TABLE canteens (
    canteen_id INT AUTO_INCREMENT PRIMARY KEY,
    canteen_name VARCHAR(100) NOT NULL,
    opening_time TIME NOT NULL,
    closing_time TIME NOT NULL,
    status ENUM('Open','Closed') DEFAULT 'Open',
    location_image VARCHAR(255)
);

-- 2. STUDENTS TABLE
CREATE TABLE students (
    student_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    usn VARCHAR(30) NOT NULL UNIQUE,
    email VARCHAR(120) NOT NULL UNIQUE,
    phone VARCHAR(15) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. ADMINS TABLE
CREATE TABLE admins (
    admin_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    canteen_id INT NOT NULL,
    role ENUM('admin') DEFAULT 'admin',
    FOREIGN KEY (canteen_id)
        REFERENCES canteens(canteen_id)
);

-- 4. FOOD ITEMS TABLE
CREATE TABLE food_items (
    food_id INT AUTO_INCREMENT PRIMARY KEY,
    canteen_id INT NOT NULL,
    food_name VARCHAR(100) NOT NULL,
    description TEXT,
    price DECIMAL(10,2) NOT NULL,
    image VARCHAR(255),
    availability BOOLEAN DEFAULT TRUE,
    preparation_time INT DEFAULT 10,
    FOREIGN KEY (canteen_id)
        REFERENCES canteens(canteen_id),
    CHECK (price >= 0)
);

-- 5. ORDERS TABLE
CREATE TABLE orders (
    order_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    student_id INT NOT NULL,
    canteen_id INT NOT NULL,
    token_number INT NOT NULL,
    token_code VARCHAR(20) NOT NULL,
    token_date DATE NOT NULL,
    total_amount DECIMAL(10,2) NOT NULL,
    payment_method ENUM(
        'UPI',
        'ONLINE',
        'CASH'
    ) NOT NULL,
    payment_status ENUM(
        'Pending',
        'Paid',
        'Failed'
    ) DEFAULT 'Pending',
    order_status ENUM(
        'Order Placed',
        'Order Accepted',
        'Preparing',
        'Ready for Pickup',
        'Collected',
        'Rejected'
    ) DEFAULT 'Order Placed',
    order_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    estimated_ready_time DATETIME,
    FOREIGN KEY (student_id)
        REFERENCES students(student_id),
    FOREIGN KEY (canteen_id)
        REFERENCES canteens(canteen_id),
    UNIQUE KEY unique_daily_token (
        canteen_id,
        token_date,
        token_number
    )
);

-- 6. ORDER ITEMS TABLE
CREATE TABLE order_items (
    order_item_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    food_id INT NOT NULL,
    quantity INT NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (order_id)
        REFERENCES orders(order_id),
    FOREIGN KEY (food_id)
        REFERENCES food_items(food_id),
    CHECK (quantity > 0),
    CHECK (price >= 0)
);

-- 7. PAYMENTS TABLE
CREATE TABLE payments (
    payment_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    transaction_id VARCHAR(150) UNIQUE,
    amount DECIMAL(10,2) NOT NULL,
    payment_status ENUM(
        'Pending',
        'Paid',
        'Failed'
    ) DEFAULT 'Pending',
    payment_time DATETIME,
    FOREIGN KEY (order_id)
        REFERENCES orders(order_id)
);

-- 8. PAYMENT ATTEMPTS TABLE
CREATE TABLE payment_attempts (
    attempt_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    student_id INT NOT NULL,
    canteen_id INT NOT NULL,
    razorpay_order_id VARCHAR(100) NOT NULL UNIQUE,
    payment_method ENUM('UPI','ONLINE') NOT NULL,
    items_json LONGTEXT NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    status ENUM('Pending','Completed') NOT NULL DEFAULT 'Pending',
    order_id BIGINT UNIQUE,
    razorpay_payment_id VARCHAR(100) UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
    FOREIGN KEY (canteen_id) REFERENCES canteens(canteen_id) ON DELETE CASCADE,
    FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE SET NULL
);

-- 9. TOKEN COUNTERS TABLE

CREATE TABLE token_counters (
    counter_id INT AUTO_INCREMENT PRIMARY KEY,
    canteen_id INT NOT NULL,
    current_token_number INT DEFAULT 0,
    token_date DATE NOT NULL,
    FOREIGN KEY (canteen_id)
        REFERENCES canteens(canteen_id),
    UNIQUE KEY unique_canteen_date (
        canteen_id,
        token_date
    )
);

-- INDEXES FOR FASTER SEARCH
CREATE INDEX idx_orders_student
ON orders(student_id);

CREATE INDEX idx_orders_canteen_status
ON orders(canteen_id, order_status);

CREATE INDEX idx_food_canteen
ON food_items(canteen_id);

INSERT INTO canteens
(canteen_name, opening_time, closing_time, status)
VALUES
('Canteen 1', '08:00:00', '17:00:00', 'Open'),
('Canteen 2', '08:00:00', '17:00:00', 'Open'),
('Canteen 3', '08:00:00', '17:00:00', 'Open');

-- CANTEEN 1
INSERT INTO food_items
(canteen_id, food_name, description, price)
VALUES
(1, 'Idli', 'Soft steamed idli', 30),
(1, 'Dosa', 'Crispy plain dosa', 40),
(1, 'Masala Dosa', 'Dosa with potato masala', 50),
(1, 'Poori', 'Poori with curry', 40),
(1, 'Tea', 'Hot tea', 10),
(1, 'Coffee', 'Fresh coffee', 15);

-- CANTEEN 2
INSERT INTO food_items
(canteen_id, food_name, description, price)
VALUES
(2, 'Veg Fried Rice', 'Vegetable fried rice', 60),
(2, 'Noodles', 'Vegetable noodles', 50),
(2, 'Sandwich', 'Fresh vegetable sandwich', 40),
(2, 'Burger', 'Vegetable burger', 60),
(2, 'Pizza', 'Vegetable pizza', 80),
(2, 'Juice', 'Fresh fruit juice', 30);

-- CANTEEN 3
INSERT INTO food_items
(canteen_id, food_name, description, price)
VALUES
(3, 'Veg Meals', 'Complete vegetarian meals', 80),
(3, 'Chapati', 'Soft chapati', 40),
(3, 'Parota', 'Layered parota', 40),
(3, 'Paneer Rice', 'Rice with paneer', 70),
(3, 'Curd Rice', 'Rice with curd', 35),
(3, 'Buttermilk', 'Fresh buttermilk', 15);

SHOW TABLES;

SELECT * FROM canteens;
SELECT * FROM food_items;