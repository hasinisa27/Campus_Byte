USE collegecanteen;

-- Store uploaded image data URLs without truncation.
ALTER TABLE canteens MODIFY COLUMN location_image LONGTEXT NULL;

-- Add image and waiting_time columns to canteens if not present
SET @col_exist := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = 'collegecanteen' AND table_name = 'canteens' AND column_name = 'image');
SET @sqlstmt := IF(@col_exist > 0, 'SELECT "image column exists"', 'ALTER TABLE canteens ADD COLUMN image VARCHAR(255) DEFAULT "/images/canteen_default.jpg"');
PREPARE stmt FROM @sqlstmt; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exist := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = 'collegecanteen' AND table_name = 'canteens' AND column_name = 'waiting_time');
SET @sqlstmt := IF(@col_exist > 0, 'SELECT "waiting_time column exists"', 'ALTER TABLE canteens ADD COLUMN waiting_time INT DEFAULT 15');
PREPARE stmt FROM @sqlstmt; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Update Canteen details with image, waiting_time, and location_image
UPDATE canteens SET 
  image = 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=600&q=80',
  location_image = 'https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?auto=format&fit=crop&w=600&q=80',
  waiting_time = 10
WHERE canteen_id = 1;

UPDATE canteens SET 
  image = 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=600&q=80',
  location_image = 'https://images.unsplash.com/photo-1582037928769-181f2644ecb7?auto=format&fit=crop&w=600&q=80',
  waiting_time = 15
WHERE canteen_id = 2;

UPDATE canteens SET 
  image = 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=600&q=80',
  location_image = 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=600&q=80',
  waiting_time = 20
WHERE canteen_id = 3;

-- Clean existing food items and insert EXACT requested items and prices
DELETE FROM food_items;

-- Canteen 1: Idli ₹30, Dosa ₹40, Masala Dosa ₹50, Poori ₹40, Tea ₹10, Coffee ₹15
INSERT INTO food_items (canteen_id, food_name, description, price, availability, preparation_time, image) VALUES
(1, 'Idli', 'Soft, fluffy steamed rice and lentil cakes served with sambar and fresh chutney', 30.00, TRUE, 5, 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=400&q=80'),
(1, 'Dosa', 'Golden crispy fermented crepe served with lentil sambar and coconut chutney', 40.00, TRUE, 8, 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=400&q=80'),
(1, 'Masala Dosa', 'Signature crispy dosa rolled with savory spiced potato masala filling', 50.00, TRUE, 10, 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=400&q=80'),
(1, 'Poori', 'Golden puffed wheat breads served with spiced potato and vegetable sagu', 40.00, TRUE, 8, 'https://images.unsplash.com/photo-1626074353765-517a681e40be?auto=format&fit=crop&w=400&q=80'),
(1, 'Tea', 'Aromatic brewed black tea with milk, fresh ginger, and cardamom', 10.00, TRUE, 3, 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=400&q=80'),
(1, 'Coffee', 'Authentic South Indian hot chicory filter coffee with frothy milk', 15.00, TRUE, 3, 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=400&q=80');

-- Canteen 2: Veg Fried Rice ₹60, Noodles ₹50, Sandwich ₹40, Burger ₹60, Pizza ₹80, Juice ₹30
INSERT INTO food_items (canteen_id, food_name, description, price, availability, preparation_time, image) VALUES
(2, 'Veg Fried Rice', 'Fragrant basmati rice tossed in a hot wok with finely chopped garden vegetables', 60.00, TRUE, 12, 'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=400&q=80'),
(2, 'Noodles', 'Classic Indo-Chinese stir-fried hakka noodles with crunchy bell peppers and cabbage', 50.00, TRUE, 10, 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=400&q=80'),
(2, 'Sandwich', 'Triple layered grilled sandwich loaded with sliced cucumbers, tomatoes, and herbs', 40.00, TRUE, 6, 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=400&q=80'),
(2, 'Burger', 'Crispy spiced vegetable patty topped with lettuce, sliced tomato, and creamy sauce', 60.00, TRUE, 10, 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=400&q=80'),
(2, 'Pizza', 'Fresh personal pan pizza with rich marinara, mozzarella cheese, and bell peppers', 80.00, TRUE, 15, 'https://images.unsplash.com/photo-1534308983496-4fabb1a015ee?auto=format&fit=crop&w=400&q=80'),
(2, 'Juice', 'Cold-pressed freshly squeezed seasonal fruit juice with no artificial flavors', 30.00, TRUE, 4, 'https://images.unsplash.com/photo-1613478223719-2ab802602423?auto=format&fit=crop&w=400&q=80');

-- Canteen 3: Veg Meals ₹80, Chapati ₹40, Parota ₹40, Paneer Rice ₹70, Curd Rice ₹35, Buttermilk ₹15
INSERT INTO food_items (canteen_id, food_name, description, price, availability, preparation_time, image) VALUES
(3, 'Veg Meals', 'Traditional wholesome platter with 2 rotis, rice, dal tadka, seasonal sabzi, curd, and salad', 80.00, TRUE, 5, 'https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?auto=format&fit=crop&w=400&q=80'),
(3, 'Chapati', 'Set of 3 freshly rolled soft whole-wheat chapatis served with mixed vegetable gravy', 40.00, TRUE, 8, 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=400&q=80'),
(3, 'Parota', '2 flaky, layered golden Malabar parotas accompanied by spicy veg korma', 40.00, TRUE, 8, 'https://images.unsplash.com/photo-1626074353765-517a681e40be?auto=format&fit=crop&w=400&q=80'),
(3, 'Paneer Rice', 'Aromatic seasoned rice cooked with succulent cottage cheese cubes and fresh herbs', 70.00, TRUE, 10, 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=400&q=80'),
(3, 'Curd Rice', 'Cooling tempered yogurt rice with mustard seeds, ginger, curry leaves, and pomegranate', 35.00, TRUE, 3, 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=400&q=80'),
(3, 'Buttermilk', 'Refreshing spiced chaas churned with roasted cumin seeds, green chilies, and mint', 15.00, TRUE, 2, 'https://images.unsplash.com/photo-1556881286-fc6915169721?auto=format&fit=crop&w=400&q=80');
