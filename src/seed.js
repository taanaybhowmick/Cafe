'use strict';
// Sample data for first run. Everything here can be changed from the owner dashboard.

const img = (id, w = 800) =>
  `https://images.unsplash.com/photo-${id}?w=${w}&q=70&auto=format&fit=crop`;

const CATEGORIES = [
  'Coffee',
  'Tea and Beverages',
  'Breakfast',
  'Snacks',
  'Sandwiches and Burgers',
  'Main Course',
  'Desserts',
  'Bakery',
];

// [category, name, description, price ₹, veg, popular, available, imageId]
const ITEMS = [
  ['Coffee', 'Classic Cappuccino', 'Double shot espresso with velvety steamed milk and a thick foam cap.', 180, 1, 1, 1, '1572442388796-11668a67e53d'],
  ['Coffee', 'Café Latte', 'Smooth espresso with lots of silky steamed milk. Mild and comforting.', 190, 1, 0, 1, '1541167760496-1628856ab772'],
  ['Coffee', 'Hazelnut Cold Coffee', 'Chilled blended coffee with hazelnut syrup and a scoop of vanilla ice cream.', 220, 1, 1, 1, '1461023058943-07fcbe16d735'],
  ['Coffee', 'Cold Brew', 'Steeped for 16 hours for a smooth, low-acid, naturally sweet cup.', 210, 1, 0, 1, '1485808191679-5f86510681a2'],
  ['Coffee', 'Americano', 'Espresso topped up with hot water. Bold and clean.', 150, 1, 0, 1, '1514432324607-a09d9b4aefdd'],
  ['Coffee', 'South Indian Filter Coffee', 'Traditional decoction with chicory, frothed with hot milk and served in a dabarah.', 120, 1, 1, 1, '1509042239860-f550ce710b93'],

  ['Tea and Beverages', 'Masala Chai', 'Assam tea brewed with ginger, cardamom and our house spice blend.', 90, 1, 1, 1, '1576092768241-dec231879fc3'],
  ['Tea and Beverages', 'Iced Lemon Tea', 'Chilled black tea with fresh lime, mint and a hint of honey.', 130, 1, 0, 1, '1556679343-c7306c1976bc'],
  ['Tea and Beverages', 'Fresh Lime Soda', 'Sweet, salted or mixed – the perfect summer cooler.', 100, 1, 0, 1, '1497534446932-c925b458314e'],
  ['Tea and Beverages', 'Berry Banana Smoothie', 'Mixed berries, banana and yoghurt blended thick.', 230, 1, 0, 1, '1505252585461-04db1eb84625'],
  ['Tea and Beverages', 'Chocolate Thick Shake', 'Rich Belgian chocolate blended with ice cream and topped with chocolate shavings.', 210, 1, 0, 0, '1553530666-ba11a7da3888'],

  ['Breakfast', 'Avocado Toast', 'Sourdough toast, smashed avocado, cherry tomatoes and chilli flakes.', 280, 1, 1, 1, '1541519227354-08fa5d50c44d'],
  ['Breakfast', 'English Breakfast', 'Two eggs any style, chicken sausages, hash brown, baked beans and toast.', 340, 0, 0, 1, '1525351484163-7529414344d8'],
  ['Breakfast', 'Buttermilk Pancakes', 'Fluffy stack served with maple syrup, butter and fresh berries.', 260, 1, 0, 1, '1567620905732-2d1ec7ab7445'],
  ['Breakfast', 'French Toast', 'Brioche dipped in cinnamon custard, pan-fried and dusted with sugar.', 240, 1, 0, 1, '1484723091739-30a097e8f929'],

  ['Snacks', 'Peri Peri Fries', 'Crispy fries tossed in our spicy peri peri seasoning.', 150, 1, 1, 1, '1573080496219-bb080dd4f877'],
  ['Snacks', 'Punjabi Samosa (2 pcs)', 'Flaky pastry stuffed with spiced potato and peas, with mint chutney.', 80, 1, 0, 1, '1601050690597-df0568f70950'],
  ['Snacks', 'Loaded Nachos', 'Tortilla chips with cheese sauce, salsa, jalapeños and sour cream.', 220, 1, 0, 1, '1562967914-608f82629710'],

  ['Sandwiches and Burgers', 'Grilled Veg Club Sandwich', 'Triple-decker with grilled veggies, cheese, lettuce and pesto mayo.', 230, 1, 0, 1, '1528735602780-2552fd46c7af'],
  ['Sandwiches and Burgers', 'Classic Chicken Burger', 'Crispy fried chicken, lettuce, cheddar and smoky house sauce.', 290, 0, 1, 1, '1568901346375-23c9450c58cd'],
  ['Sandwiches and Burgers', 'Double Cheese Veg Burger', 'Crunchy veg patty with two slices of cheese and caramelised onions.', 250, 1, 0, 1, '1550547660-d9450f859349'],
  ['Sandwiches and Burgers', 'Chicken Tikka Sandwich', 'Tandoori chicken tikka, onions and mint mayo on toasted bread.', 260, 0, 0, 1, '1539252554453-80ab65ce3586'],

  ['Main Course', 'Penne Arrabbiata', 'Penne in a spicy tomato, garlic and basil sauce with parmesan.', 320, 1, 0, 1, '1621996346565-e3dbc646d9a9'],
  ['Main Course', 'Butter Chicken with Rice', 'Creamy tomato-butter chicken curry served with jeera rice.', 380, 0, 1, 1, '1565557623262-b51c2513a641'],
  ['Main Course', 'Chicken Dum Biryani', 'Fragrant basmati layered with spiced chicken, served with raita.', 360, 0, 0, 1, '1563379091339-03b21ab4a4f8'],
  ['Main Course', 'Buddha Bowl', 'Quinoa, roasted veggies, chickpeas, greens and tahini dressing.', 330, 1, 0, 1, '1512621776951-a57141f2eefd'],

  ['Desserts', 'Chocolate Fudge Brownie', 'Warm, gooey brownie served with a scoop of vanilla ice cream.', 190, 1, 1, 1, '1606313564200-e75d5e30476c'],
  ['Desserts', 'Blueberry Cheesecake', 'Creamy baked cheesecake with a blueberry compote topping.', 240, 1, 0, 1, '1533134242443-d4fd215305ad'],
  ['Desserts', 'Ice Cream Sundae', 'Three scoops, chocolate sauce, nuts and a cherry on top.', 200, 1, 0, 1, '1563805042-7684c019e1cb'],

  ['Bakery', 'Butter Croissant', 'Flaky, buttery, baked fresh every morning.', 130, 1, 1, 1, '1555507036-ab1f4038808a'],
  ['Bakery', 'Chocolate Chip Cookies (3 pcs)', 'Crisp edges, chewy centre, loaded with chocolate chips.', 120, 1, 0, 1, '1558961363-fa8fdf82db35'],
  ['Bakery', 'Blueberry Muffin', 'Soft muffin bursting with blueberries and a crumble top.', 110, 1, 0, 1, '1607958996333-41aef7caefaa'],
  ['Bakery', 'Sourdough Loaf', 'Slow-fermented artisan loaf. Take one home!', 260, 1, 0, 1, '1509440159596-0249088772ff'],
];

function isoDate(offsetDays) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

/** Returns the [sql, args] statements that insert all sample data. */
module.exports = function seedStatements() {
  const S = [];
  const stmt = (sql) => ({ run: (...args) => S.push([sql, args]) });
  const insCat = stmt('INSERT INTO categories (id, name, slug, sort_order) VALUES (?, ?, ?, ?)');
  const catIds = {};
  CATEGORIES.forEach((name, i) => {
    const slug = name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    catIds[name] = i + 1;
    insCat.run(i + 1, name, slug, i + 1);
  });

  const insItem = stmt(`INSERT INTO menu_items
    (category_id, name, description, price_paise, image_url, is_veg, is_popular, is_available, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  ITEMS.forEach(([cat, name, desc, price, veg, popular, avail, imageId], i) => {
    insItem.run(catIds[cat], name, desc, price * 100, img(imageId), veg, popular, avail, i + 1);
  });

  const insOffer = stmt(`INSERT INTO offers
    (title, description, discount_label, image_url, valid_from, valid_until, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  insOffer.run('Breakfast Combo', 'Any breakfast plate + any hot coffee. Served 8 AM – 11 AM every day.', '₹349 Combo', img('1533089860892-a7c6f0a88666'), isoDate(0), isoDate(60), 1);
  insOffer.run('Happy Hours', 'Flat 20% off on all cold coffees and smoothies between 3 PM and 6 PM on weekdays.', '20% OFF', img('1461023058943-07fcbe16d735'), isoDate(0), isoDate(30), 2);
  insOffer.run('Burger + Fries Meal', 'Any burger with peri peri fries and a fresh lime soda.', 'Save ₹80', img('1550547660-d9450f859349'), isoDate(0), isoDate(45), 3);

  const insBanner = stmt(`INSERT INTO banners
    (title, subtitle, image_url, button_text, button_link, sort_order) VALUES (?, ?, ?, ?, ?, ?)`);
  insBanner.run('Good Coffee. Good Food. Good Mood.', 'Freshly brewed coffee, hearty meals and warm bakes – made with love, every single day.', img('1501339847302-ac426a4a7cbb', 1600), 'View Menu', '/menu', 1);
  insBanner.run('New: Hazelnut Cold Coffee', 'Our creamiest cold coffee yet. Try it this week!', img('1554118811-1e0d58224f24', 1600), 'See Coffee Menu', '/menu?category=coffee', 2);

  const insSetting = stmt('INSERT INTO settings (key, value) VALUES (?, ?)');
  const settings = {
    cafe_name: 'The Daily Brew',
    tagline: 'Good Coffee. Good Food. Good Mood.',
    welcome_title: 'Welcome to The Daily Brew',
    welcome_message: 'Your neighbourhood cafe for great coffee, comforting food and good conversations. Whether you are grabbing a quick cappuccino on the way to work or settling in for a lazy weekend brunch, there is always a warm seat waiting for you.',
    address: 'Shop 4, Green Park Plaza, MG Road, Bengaluru, Karnataka 560001',
    phone: '+91 98765 43210',
    whatsapp: '919876543210',
    email: 'hello@thedailybrew.example',
    maps_query: 'MG Road, Bengaluru, Karnataka',
    instagram_url: 'https://instagram.com/',
    facebook_url: 'https://facebook.com/',
    x_url: '',
    youtube_url: '',
  };
  for (const [k, v] of Object.entries(settings)) insSetting.run(k, v);

  const insHours = stmt('INSERT INTO opening_hours (day, open_time, close_time, is_closed) VALUES (?, ?, ?, 0)');
  for (let d = 0; d < 7; d++) {
    insHours.run(d, d >= 5 ? '08:00' : '07:30', d >= 5 ? '23:00' : '22:00');
  }
  return S;
};
