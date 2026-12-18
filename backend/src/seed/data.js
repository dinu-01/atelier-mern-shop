export const CATEGORIES = [
  { name: "Men's Fashion", slug: 'men', description: 'Considered essentials and sharp tailoring for every day.', order: 1,
    subs: ['T-Shirts', 'Shirts', 'Polo Shirts', 'Jeans', 'Trousers', 'Shorts', 'Jackets', 'Hoodies', 'Activewear', 'Formal Wear'] },
  { name: "Women's Fashion", slug: 'women', description: 'Fluid silhouettes, soft texture and quiet confidence.', order: 2,
    subs: ['Dresses', 'Tops', 'Blouses', 'T-Shirts', 'Jeans', 'Trousers', 'Skirts', 'Jackets', 'Activewear', 'Party Wear'] },
  { name: "Kids' Fashion", slug: 'kids', description: 'Comfortable, hard-wearing pieces made for play.', order: 3,
    subs: ["Boys' Clothing", "Girls' Clothing", 'Baby Clothing', 'T-Shirts', 'Dresses', 'Shorts', 'Pants', 'School Clothing', "Kids' Sets"] },
];
export const BRANDS = ['Atelier Studio', 'Atelier Essentials', 'Ceylon Loom', 'Little Atelier'];
export const COLOURS = {
  Black: '#171717', White: '#FFFFFF', Blue: '#2563EB', Navy: '#1F2A44', Beige: '#D8C3A5', Olive: '#6B7045', Terracotta: '#B5654A',
  Sage: '#9CAF98', Charcoal: '#44464B', 'Dusty Pink': '#D4A5A5', Burgundy: '#6E1F32', Mustard: '#C99A2E', 'Sky Blue': '#9CC3E6', Ivory: '#EFE9DD',
};
export const SIZES = [
  ...['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'].map((label, i) => ({ label, group: 'alpha', displayOrder: i, chest: `${82 + i * 5}-${86 + i * 5} cm`, waist: `${66 + i * 5}-${70 + i * 5} cm`, hip: `${88 + i * 5}-${92 + i * 5} cm` })),
  ...['28', '30', '32', '34', '36', '38'].map((label, i) => ({ label, group: 'waist', displayOrder: i, waist: `${Math.round(label * 2.54)} cm`, hip: `${Math.round(label * 2.54) + 18} cm`, description: `Waist ${label} inches` })),
  ...[['0-6M', '62-68'], ['6-12M', '68-80'], ['2-3Y', '92-98'], ['4-5Y', '104-110'], ['6-7Y', '116-122'], ['8-9Y', '128-134'], ['10-11Y', '140-146']]
    .map(([label, h], i) => ({ label, group: 'kids', displayOrder: i, length: `Height ${h} cm` })),
];
const A = ['S', 'M', 'L', 'XL']; const W = ['XS', 'S', 'M', 'L']; const Wa = ['30', '32', '34', '36']; const K = ['2-3Y', '4-5Y', '6-7Y', '8-9Y']; const B = ['0-6M', '6-12M'];
// [category, subcategory, name, art, price LKR, discount LKR | 0, colours, sizes, material, flags]
export const PRODUCTS = [
  ['men', 'T-Shirts', 'Premium Cotton T-Shirt', 'tee', 3490, 0, ['Black', 'White', 'Blue'], A, '100% combed cotton', 'nf'],
  ['men', 'T-Shirts', 'Heavyweight Pocket Tee', 'tee', 3990, 2990, ['Olive', 'Charcoal'], A, 'Organic cotton jersey', 'x'],
  ['men', 'Shirts', 'Linen Resort Shirt', 'shirt', 7990, 0, ['Ivory', 'Sky Blue', 'Terracotta'], A, '100% European linen', 'nf'],
  ['men', 'Shirts', 'Oxford Button-Down Shirt', 'shirt', 6990, 5490, ['White', 'Sky Blue'], A, 'Cotton oxford', ''],
  ['men', 'Polo Shirts', 'Classic Pique Polo', 'polo', 4990, 0, ['Navy', 'Burgundy', 'White'], A, 'Cotton pique', 'f'],
  ['men', 'Jeans', 'Straight Fit Selvedge Jeans', 'jeans', 9990, 0, ['Navy', 'Black'], Wa, '98% cotton, 2% elastane', 'f'],
  ['men', 'Trousers', 'Pleated Chino Trousers', 'trousers', 8490, 6790, ['Beige', 'Olive'], Wa, 'Cotton twill', 'x'],
  ['men', 'Shorts', 'Weekend Chino Shorts', 'shorts', 4490, 0, ['Beige', 'Navy'], Wa, 'Cotton twill', ''],
  ['men', 'Jackets', 'Harrington Jacket', 'jacket', 14990, 0, ['Olive', 'Navy'], A, 'Water-resistant cotton blend', 'nf'],
  ['men', 'Hoodies', 'Brushed Fleece Hoodie', 'hoodie', 8990, 6990, ['Charcoal', 'Beige', 'Black'], A, 'Cotton fleece', 'x'],
  ['men', 'Activewear', 'Motion Training Tee', 'tee', 3290, 0, ['Black', 'Blue'], A, 'Recycled polyester', 'n'],
  ['men', 'Formal Wear', 'Tailored Single-Breasted Blazer', 'jacket', 24990, 0, ['Charcoal', 'Navy'], A, 'Wool blend', 'f'],
  ['women', 'Dresses', 'Linen Midi Dress', 'dress', 11990, 0, ['Terracotta', 'Sage', 'Black'], W, 'Linen-viscose blend', 'nf'],
  ['women', 'Dresses', 'Wrap Day Dress', 'dress', 9490, 7490, ['Navy', 'Mustard'], W, 'Viscose crepe', 'x'],
  ['women', 'Tops', 'Ribbed Scoop Top', 'tee', 3290, 0, ['Ivory', 'Black', 'Dusty Pink'], W, 'Cotton rib', 'n'],
  ['women', 'Blouses', 'Satin Volume Blouse', 'blouse', 6490, 0, ['Ivory', 'Dusty Pink', 'Burgundy'], W, 'Satin polyester', 'f'],
  ['women', 'T-Shirts', 'Relaxed Boyfriend Tee', 'tee', 2990, 2390, ['White', 'Sage'], W, '100% cotton', ''],
  ['women', 'Jeans', 'High-Rise Wide Jeans', 'jeans', 9490, 0, ['Sky Blue', 'Black'], ['28', '30', '32', '34'], 'Rigid cotton denim', 'nf'],
  ['women', 'Trousers', 'Fluid Tailored Trousers', 'trousers', 8990, 0, ['Beige', 'Black'], W, 'Viscose twill', ''],
  ['women', 'Skirts', 'A-Line Midi Skirt', 'skirt', 6990, 5590, ['Olive', 'Beige'], W, 'Cotton poplin', 'x'],
  ['women', 'Jackets', 'Cropped Utility Jacket', 'jacket', 13490, 0, ['Beige', 'Sage'], W, 'Cotton canvas', 'n'],
  ['women', 'Activewear', 'Studio Zip Hoodie', 'hoodie', 7490, 0, ['Dusty Pink', 'Charcoal'], W, 'Modal fleece', ''],
  ['women', 'Party Wear', 'Evening Slip Dress', 'dress', 15990, 12990, ['Black', 'Burgundy'], W, 'Satin', 'f'],
  ['kids', "Boys' Clothing", 'Boys Explorer Shirt', 'shirt', 3490, 0, ['Sky Blue', 'Olive'], K, 'Cotton', ''],
  ['kids', "Girls' Clothing", 'Girls Gathered Blouse', 'blouse', 3290, 0, ['Dusty Pink', 'Ivory'], K, 'Cotton voile', 'n'],
  ['kids', 'Baby Clothing', 'Organic Cotton Romper', 'romper', 2990, 0, ['Ivory', 'Sage', 'Sky Blue'], B, 'Organic cotton', 'nf'],
  ['kids', 'T-Shirts', 'Kids Everyday Tee', 'tee', 1690, 1290, ['Mustard', 'Blue', 'White'], K, '100% cotton', 'x'],
  ['kids', 'Dresses', 'Twirl Party Dress', 'dress', 4990, 0, ['Burgundy', 'Dusty Pink'], K, 'Cotton with tulle lining', 'f'],
  ['kids', 'Shorts', 'Pull-On Play Shorts', 'shorts', 1990, 0, ['Navy', 'Olive'], K, 'Cotton jersey', ''],
  ['kids', 'Pants', 'Soft Jogger Pants', 'trousers', 2690, 0, ['Charcoal', 'Navy'], K, 'Cotton fleece', ''],
  ['kids', 'School Clothing', 'School Uniform Shirt', 'shirt', 2290, 0, ['White', 'Sky Blue'], ['4-5Y', '6-7Y', '8-9Y', '10-11Y'], 'Easy-care poly cotton', ''],
  ['kids', "Kids' Sets", 'Weekend Two-Piece Set', 'set', 4290, 3490, ['Terracotta', 'Sage'], K, 'Cotton', 'x'],
];
