import type { Category, Condition, SellerKind } from '../shared/catalog.ts'

/** Made-up sellers and stock for the demo website and the browser checks. None of it is ever put into a real site. */

export type SampleShop = { owner: string; kind: SellerKind; name: string; county: string; area: string; verified: boolean }
export const SHOPS = {
  njeri: { owner: 'Njeri Kamau', kind: 'wholesaler', name: 'Njeri Wholesale Stores', county: 'Nairobi', area: 'Kamukunji, stall 14', verified: true },
  juma: { owner: 'Juma Said', kind: 'retailer', name: 'Pwani Fashion House', county: 'Mombasa', area: 'Marikiti, near the clock', verified: true },
  achieng: { owner: 'Achieng Odhiambo', kind: 'wholesaler', name: 'Lakeside Cereals', county: 'Kisumu', area: 'Kibuye market, row C', verified: true },
  kiptoo: { owner: 'Kiptoo Rono', kind: 'retailer', name: 'Rift Hardware and Paints', county: 'Uasin Gishu', area: 'Eldoret, Oloo Street', verified: false },
  wairimu: { owner: 'Wairimu Ndungu', kind: 'retailer', name: 'Wairimu Bags and Shoes', county: 'Nakuru', area: 'Nakuru town, Kenyatta Avenue', verified: false },
  mutua: { owner: 'Mutua Musyoka', kind: 'retailer', name: 'Mutua Gadgets', county: 'Machakos', area: 'Machakos town, opposite the bus park', verified: true },
  faith: { owner: 'Faith Chebet', kind: 'individual', name: 'Faith', county: 'Nairobi', area: 'Kilimani, near the market', verified: false },
  baraka: { owner: 'Baraka Mwangi', kind: 'individual', name: 'Baraka', county: 'Kiambu', area: 'Thika, Section 9', verified: false },
  green: { owner: 'Grace Wanjiku', kind: 'wholesaler', name: 'Green Hills Nursery', county: 'Kiambu', area: 'Limuru road, after the junction', verified: false },
} satisfies Record<string, SampleShop>

export type Sample = {
  /** Also the name of its photographs: basins-1.jpg, basins-2.jpg. */
  id: string
  photos: number
  shop: keyof typeof SHOPS
  title: string
  description: string
  category: Category
  condition: Condition
  originalPrice: number
  price: number
  unit: string
  quantity: number
  minOrder: number
  /** Days from today. */
  closes: number
  hoursAgo: number
}

const s = (
  id: string, photos: number, shop: keyof typeof SHOPS, category: Category, title: string, originalPrice: number, price: number, unit: string,
  quantity: number, minOrder: number, closes: number, hoursAgo: number, description: string, condition: Condition = 'new',
): Sample => ({ id, photos, shop, title, description, category, condition, originalPrice, price, unit, quantity, minOrder, closes, hoursAgo })

export const STOCK: Sample[] = [
  s('basins', 1, 'njeri', 'home', 'Plastic basins, mixed sizes and colours', 350, 180, 'piece', 640, 12, 1, 0.4, 'Clearing the store before new stock lands. Small, medium and large, all colours mixed. No cracks. We can load your pick-up.'),
  s('handbags', 1, 'wairimu', 'shoes', 'Second-hand handbags, sorted', 2400, 950, 'piece', 130, 1, 3, 2, 'Shoulder bags, totes and clutches, cleaned and checked. Come and choose from the shelf. Five or more and we talk.', 'used'),
  s('tomatoes', 1, 'green', 'food', 'Fresh tomatoes, must go today', 110, 55, 'kg', 300, 10, 0, 3, 'Picked yesterday. Firm and ripe mixed, good for hotels and kiosks. Bring your own crates.'),
  s('towels', 4, 'njeri', 'home', 'Cotton bath towels, four colours', 850, 420, 'piece', 260, 6, 9, 5, 'Thick cotton, 70 by 140 cm. Green, purple, orange and teal. Hotel order that was cancelled.'),
  s('armchair', 4, 'faith', 'furniture', 'Red velvet armchair, moving house', 28000, 11500, 'piece', 1, 1, 4, 8, 'In very good condition, no stains or tears. Comes from a home without pets. You arrange transport.', 'used'),
  s('rice', 1, 'achieng', 'food', 'Rice in 50 kg sacks', 7800, 6200, 'sack', 85, 2, 12, 11, 'Long grain, milled last month. We are emptying one godown. Weigh any sack before you pay.'),
  s('shirts', 1, 'juma', 'clothing', 'Men’s checked shirts, M to XXL', 1500, 600, 'piece', 340, 5, 7, 20, 'Brushed cotton, long sleeves. Last season’s colours. Mixed sizes in every five.'),
  s('phone', 1, 'mutua', 'electronics', 'Android phone, 128 GB, display unit', 24500, 15900, 'piece', 3, 1, 5, 26, 'Shop display phones, all working, with charger and box. Light marks on the back of one.', 'open_box'),
  s('tyres', 2, 'kiptoo', 'auto', 'Part-worn car tyres, 14 to 17 inch', 6500, 2800, 'piece', 210, 2, 20, 30, 'Good tread, no patches. Tell us your size and we pull them out for you. Fitting is extra.', 'used'),
  s('beans', 2, 'achieng', 'food', 'Beans, green grams and maize, per kilo', 190, 135, 'kg', 1800, 25, 15, 33, 'Dry, sorted and free of weevils. Yellow beans, green grams, black beans and maize from the same store.'),
  s('spray', 1, 'kiptoo', 'hardware', 'Spray paint, mixed colours, 400 ml', 650, 290, 'can', 480, 12, 30, 47, 'Full cans from a shop that closed. Gloss and matt. Sold as mixed dozens.'),
  s('slipons', 1, 'wairimu', 'shoes', 'Men’s canvas slip-ons, sizes 40 to 44', 2800, 1300, 'pair', 46, 1, 8, 50, 'Grey-green canvas with a soft inside. Boxes are damaged, the shoes are not.'),
  s('laptop', 2, 'baraka', 'electronics', '13-inch laptop, 16 GB, works well', 68000, 39000, 'piece', 1, 1, 6, 55, 'Two years old, battery holds about five hours. Charger included. Test it before you pay.', 'used'),
  s('fabric', 2, 'juma', 'clothing', 'Printed fabric, six-yard pieces', 1800, 850, 'piece', 175, 3, 11, 70, 'Bright woven and printed patterns. Last pieces of each design, so come early for the best ones.'),
  s('makeup', 1, 'wairimu', 'beauty', 'Make-up brushes and lipstick sets', 1900, 800, 'set', 60, 1, 14, 75, 'Brush roll with lipstick and foundation. Sealed. Expiry dates are a year away or more.'),
  s('pans', 1, 'njeri', 'home', 'Non-stick frying pans, 20 to 28 cm', 2200, 990, 'piece', 150, 3, 18, 96, 'Display stock from a supermarket that is changing suppliers. Labels still on.'),
  s('books', 1, 'mutua', 'office', 'Exercise books, 96 pages, bright covers', 75, 38, 'piece', 3600, 48, 2, 100, 'Left over from back to school. Squared and ruled. Sold in packs of 48.'),
  s('seedlings', 2, 'green', 'farm', 'Flower and vegetable seedlings', 60, 25, 'pot', 2400, 50, 10, 120, 'Hardened off and ready to plant. Mixed trays. We are clearing a greenhouse for repairs.'),
  s('speaker', 1, 'mutua', 'electronics', 'Bluetooth speakers, opened boxes', 3900, 1950, 'piece', 28, 1, 13, 130, 'Customer returns, each one tested. Small, loud, charges by USB.', 'open_box'),
  s('tshirts', 1, 'juma', 'clothing', 'Plain cotton T-shirts for printing', 550, 260, 'piece', 900, 20, 25, 150, 'Heavy cotton in six colours, S to XL. Good for uniforms, teams and events.'),
  s('oil', 1, 'achieng', 'food', 'Cooking oil, 1 litre bottles', 420, 310, 'bottle', 540, 12, 16, 170, 'Best before is five months away, so the supermarkets will not take it. Sealed.'),
  s('bicycle', 1, 'faith', 'other', 'City bicycle with basket', 18000, 7500, 'piece', 1, 1, 21, 190, 'Rides well. New brake pads, one small scratch. I no longer use it.', 'used'),
  s('blocks', 1, 'baraka', 'baby', 'Building blocks for children, 2 kg bag', 3200, 1400, 'bag', 9, 1, 19, 210, 'Washed and sorted. Mostly blue pieces. Suits children over four.', 'used'),
  s('headphones', 1, 'mutua', 'electronics', 'Wired studio headphones', 8500, 4700, 'piece', 7, 1, 17, 230, 'Clear sound and padded band. Last seven, then no more.'),
  s('kidshoes', 1, 'wairimu', 'baby', 'Children’s canvas shoes, blue and white', 900, 350, 'pair', 120, 2, 22, 260, 'Sizes 24 to 32. Good for indoor games and school.'),
  s('rooftiles', 1, 'kiptoo', 'hardware', 'Clay roof tiles from a finished job', 120, 55, 'tile', 3100, 200, 40, 300, 'Extra tiles from a completed roof. Some have moss, none are broken. You collect.', 'used'),
  s('plates', 2, 'njeri', 'home', 'Unbreakable dinner plates, red', 180, 85, 'piece', 720, 24, 28, 330, 'Strong plastic plates for hotels, schools and events. Sold by two dozen.'),
]

export const dayFromNow = (days: number) => new Date(Date.now() + 3 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10)

/** A sample as the "Add a product" form would send it. */
export const asForm = ({ id: _id, photos: _photos, shop: _shop, closes, hoursAgo: _hours, ...rest }: Sample) => ({ ...rest, closesOn: dayFromNow(closes) })
