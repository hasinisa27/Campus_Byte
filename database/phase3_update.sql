USE collegecanteen;

-- Add the display token to existing databases and backfill old orders.
SET @token_code_exists := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'orders' AND column_name = 'token_code'
);
SET @token_sql := IF(@token_code_exists = 0,
  'ALTER TABLE orders ADD COLUMN token_code VARCHAR(20) NULL AFTER token_number',
  'SELECT "orders.token_code already exists"');
PREPARE token_stmt FROM @token_sql;
EXECUTE token_stmt;
DEALLOCATE PREPARE token_stmt;

UPDATE orders
SET token_code = CONCAT('C', canteen_id, '-', LPAD(token_number, 3, '0'))
WHERE token_code IS NULL OR token_code = '';
ALTER TABLE orders MODIFY COLUMN token_code VARCHAR(20) NOT NULL;

CREATE TABLE IF NOT EXISTS payment_attempts (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;