export type CatalogueEntry = [
  name: string,
  icon: string,
  minPrice: number,
  maxPrice: number,
  groups: Record<string, string>,
];

export const catalogue: CatalogueEntry[] = [
  ['Books (CSE)', '📚', 150, 700, {
    'DSA & Algorithms': 'Data Structures and Algorithms|DSA with Java|DSA with C++|DSA with Python|Introduction to Algorithms|Algorithms Unlocked|Data Structures Using C|Competitive Programming|Coding Interview Preparation|LeetCode Practice|Problem Solving|Algorithms and Complexity',
    'Java': 'Core Java|Advanced Java|Java Programming|Java Complete Reference|Java for Beginners|OOP with Java|Java Collections Framework|JDBC Programming|Spring Boot|Spring Framework|Java Interview Preparation',
    'Python': 'Python Basics|Python Crash Course|Advanced Python|Python for Data Science|Python for AI and ML|Python Programming Practice|Django|Flask',
    'C and C++': 'Let Us C|Programming in ANSI C|C Programming for Beginners|C++ Programming|Object Oriented Programming|C++ STL|C and C++ Interview Preparation',
    'AI and ML': 'Artificial Intelligence|Machine Learning|Deep Learning|Natural Language Processing|Computer Vision|Neural Networks|Generative AI|Large Language Models|Data Science|Reinforcement Learning|Pattern Recognition|AI with Python',
    'Web Development': 'HTML and CSS|JavaScript|React JS|Node JS|Express JS|Full Stack Development|MERN Stack|Web Design|Bootstrap|REST API Development',
    'Core CS': 'Database Management Systems|SQL and MySQL|Operating Systems|Computer Networks|Software Engineering|Software Testing|Compiler Design|Computer Organization|Computer Architecture|Theory of Computation|Discrete Mathematics|Cloud Computing|Cyber Security|Computer Graphics|System Design',
    'Exam & Placement': 'GATE CSE|Aptitude|Logical Reasoning|Quantitative Aptitude|Verbal Ability|Technical Interview Preparation|Previous Year Question Papers|Semester Examination|University Notes|Placement Preparation|TCS NQT Preparation|Infosys Preparation',
  }],
  ['Notebooks', '📒', 25, 120, {
    All: 'Single Line Notebook|Double Line Notebook|Four Line Notebook|Plain Notebook|Ruled Notebook|Graph Notebook|Practical Notebook|Lab Record Book|Spiral Notebook|Hardbound Notebook|Softbound Notebook|A4 Notebook|A5 Notebook|Pocket Notebook|Long Notebook|Subject Wise Notebook|Project Notebook|Drawing Notebook|Rough Notebook|Assignment Notebook|Classwork Notebook|College Register|Attendance Register|Recycled Paper Notebook|Premium Notebook|Aesthetic Notebook|Diary Notebook|100 Page Notebook|172 Page Notebook|200 Page Notebook|300 Page Notebook|Multi Subject Notebook|Engineering Practical Copy',
  }],
  ['Pens & Writing', '🖊️', 10, 40, {
    Pens: 'Blue Ball Pen|Black Ball Pen|Red Ball Pen|Gel Pen|Rollerball Pen|Fountain Pen|Retractable Pen|Refillable Pen|Smooth Writing Pen|Exam Pen|Premium Pen|Multicolour Pen|3-in-1 Pen|5-in-1 Pen|Glitter Pen|Pastel Pen|Metallic Pen|Fine Tip Pen|Calligraphy Pen|Brush Pen|Signature Pen|Transparent Pen|Pen Set',
    Pencils: 'HB Pencil|2B Pencil|4B Pencil|6B Pencil|Mechanical Pencil|Pencil Lead Refills|Wooden Pencil|Colour Pencil|Sketch Pencil|Charcoal Pencil|Drawing Pencil Set',
    Other: 'Eraser|Sharpener|Whitener|Correction Tape|Highlighter|Permanent Marker|Whiteboard Marker|Fineliner|Brush Marker|Pencil Pouch|Pen Stand|Desk Pen Holder|Geometry Box|Scale|Ruler|Sticky Notes|Page Markers',
  }],
  ['Art & Craft', '🎨', 30, 250, {
    Colours: 'Watercolour Set|Acrylic Colours|Poster Colours|Oil Pastels|Wax Crayons|Colour Pencils|Sketch Pens|Brush Markers|Chisel Markers|Alcohol Markers|Fabric Colours|Glass Colours|Metallic Colours|Glitter Colours|Calligraphy Colour Set',
    Drawing: 'Paint Brushes|Brush Set|Palette|Canvas Board|Drawing Sheets|Cartridge Sheets|Sketchbook|Drawing Book|Tracing Paper|Graph Paper|A4 Art Paper|A3 Art Paper|Watercolour Paper|Canvas Paper|Charcoal Paper',
    Craft: 'Origami Paper|Glitter Paper|Foam Sheets|Chart Paper|Handmade Paper|Colour Paper|Decorative Stickers|Washi Tape|Craft Tape|Ribbons|Gift Wrappers|Decorative Flowers|Beads|Sequins|Clay|Air Dry Clay|DIY Craft Kit|Craft Scissors|Glue Stick|Fevicol|Fevi Kwik|Double Sided Tape|Paper Cutter|Craft Punch|Quilling Paper|Quilling Tools|Scrapbook|Decorative Paper',
  }],
  ['Files & Paper', '📁', 20, 100, {
    All: 'A4 Sheets|A3 Sheets|Ruled Sheets|Plain Sheets|Graph Sheets|Practical File|Channel File|Cover File|Button File|Ring Binder|Document Folder|Plastic Folder|Exam Pad|Clipboard|Brown Book Covers|Transparent Book Covers|Sticky Notes|Index Cards|Envelopes|Project Report File|Spiral Binding Covers|Report Covers|Certificate Folder|File Dividers|Document Organizer',
  }],
  ['College & Hostel', '🎒', 100, 900, {
    All: 'College Bag|Laptop Bag|Backpack|Water Bottle|Steel Bottle|Thermos Bottle|Lunch Box|Mug|Bedsheet|Pillow|Pillow Cover|Blanket|Storage Box|Laundry Bag|Clothes Hangers|Desk Organizer|Table Lamp|Alarm Clock|Umbrella|Lock|Keychain|Room Decorations|Shoe Rack|Mini Dustbin|Study Table|Desk Mat|Room Organizer|Travel Pouch|Toiletry Bag',
  }],
  ['Electronics', '🎧', 150, 1500, {
    All: 'Wireless Earbuds|Wired Earphones|Headphones|Bluetooth Speaker|Computer Mouse|Wireless Mouse|Keyboard|Mechanical Keyboard|Mouse Pad|USB Drive|Memory Card|Laptop Stand|Mobile Stand|Phone Cover|Charger|Charging Cable|Power Bank|Laptop Sleeve|Webcam Cover|Ring Light|USB Hub|HDMI Cable|Laptop Cooling Pad|Screen Cleaning Kit|OTG Adapter|Phone Holder|Laptop Accessories',
  }],
  ['Fashion', '👜', 40, 600, {
    All: 'Earrings|Stud Earrings|Hoop Earrings|Rings|Bracelet|Necklace|Hair Clips|Scrunchies|Hair Band|Watch|Wallet|Sunglasses|Cap|Tote Bag|Keychain|Badges|Brooch|Scarf|Belt|Mini Purse|Shoulder Bag|Fashion Accessories',
  }],
  ['Beauty & Care', '🧴', 30, 400, {
    All: 'Lip Balm|Hand Cream|Sunscreen|Face Wash|Body Lotion|Perfume|Deodorant|Comb|Hair Brush|Mirror|Makeup Pouch|Nail Paint|Hand Sanitizer|Wet Wipes|Tissues|Hair Accessories|Travel Toiletry Kit',
  }],
  ['Engineering & Lab', '🧪', 20, 900, {
    All: 'Practical Khata|Lab Record Book|Engineering Drawing Sheets|Drawing Board|Mini Drafter|Geometry Box|Set Squares|Protractor|Compass|Scientific Calculator|Graph Papers|Vernier Caliper|Micrometer Screw Gauge|Breadboard|Jumper Wires|Arduino Board|Electronic Components|Resistors|LEDs|Sensors|Solderless Kit|Circuit Components|Digital Multimeter|Project Kit',
  }],
  ['Sports & Fitness', '🏸', 80, 800, {
    All: 'Badminton Racket|Shuttlecocks|Football|Cricket Accessories|Skipping Rope|Yoga Mat|Resistance Bands|Gym Gloves|Sports Bottle|Sports Bag|Table Tennis Accessories|Volleyball|Basketball|Fitness Accessories',
  }],
  ['Gifts & Others', '🎁', 20, 500, {
    All: 'Birthday Card|Greeting Card|Gift Box|Gift Wrappers|Ribbons|Photo Frame|Soft Toy|Handmade Gift|Keychain|Personalized Mug|Mini Plant|Decorative Lights|Stickers|Scrapbook|Memory Album|Desk Decoration|Gift Hamper|Handmade Card|Photo Album',
  }],
];

export const conditions = ['New', 'Like New', 'Good', 'Used'] as const;

export const subsOf = (category: string): string[] => {
  const groups = catalogue.find(c => c[0] === category)?.[4];
  if (!groups) return [];
  const entries = Object.entries(groups);
  return entries.length === 1 ? entries[0][1].split('|') : Object.keys(groups);
};

export interface SeedProduct {
  id: number;
  name: string;
  category: string;
  sub: string;
  description: string;
  price: number;
  original: number;
  condition: string;
  college: string;
  quantity: number;
  seller: string;
}

export const seedProducts: SeedProduct[] = [
  { id: 1, name: 'Data Structures and Algorithms', category: 'Books (CSE)', sub: 'DSA & Algorithms', description: 'Essential DSA textbook covering arrays, trees, graphs, dynamic programming, and interview patterns.', price: 450, original: 562, condition: 'New', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 2, name: 'Core Java', category: 'Books (CSE)', sub: 'Java', description: 'Comprehensive Core Java guide for semester exams and placement prep.', price: 320, original: 400, condition: 'Like New', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 3, name: 'Python Crash Course', category: 'Books (CSE)', sub: 'Python', description: 'Hands-on Python reference with projects and exercises.', price: 380, original: 475, condition: 'Good', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 5, name: 'Operating Systems', category: 'Books (CSE)', sub: 'Core CS', description: 'Standard OS textbook for CSE students covering processes, memory, and file systems.', price: 350, original: 438, condition: 'New', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 6, name: 'Spiral Notebook', category: 'Notebooks', sub: 'Spiral Notebook', description: 'Smooth 200-page ruled spiral notebook ideal for lecture notes.', price: 70, original: 88, condition: 'Like New', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 7, name: 'Long Notebook', category: 'Notebooks', sub: 'Long Notebook', description: 'Classic long ruled notebook for daily college coursework.', price: 55, original: 69, condition: 'Good', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 8, name: 'Aesthetic Notebook', category: 'Notebooks', sub: 'Aesthetic Notebook', description: 'Pastel minimalist hardbound notebook for journaling and notes.', price: 110, original: 138, condition: 'Used', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 9, name: 'College Register', category: 'Notebooks', sub: 'College Register', description: 'Durable college register with crisp white ruled pages.', price: 90, original: 112, condition: 'New', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 10, name: 'A5 Notebook', category: 'Notebooks', sub: 'A5 Notebook', description: 'Compact A5 notebook that fits easily in any bag.', price: 45, original: 56, condition: 'Like New', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 11, name: 'Gel Pen', category: 'Pens & Writing', sub: 'Pens', description: 'Smooth-flow smudge-free gel pen for crisp handwriting.', price: 20, original: 25, condition: 'Good', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 12, name: 'Pen Set', category: 'Pens & Writing', sub: 'Pens', description: 'Pack of assorted smooth-writing pens for exams and assignments.', price: 40, original: 50, condition: 'Used', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 13, name: 'Mechanical Pencil', category: 'Pens & Writing', sub: 'Pencils', description: '0.5mm precision mechanical pencil for technical drawing and notes.', price: 30, original: 38, condition: 'New', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 14, name: 'Highlighter', category: 'Pens & Writing', sub: 'Other', description: 'Bright pastel chisel-tip highlighter for quick exam revision.', price: 35, original: 44, condition: 'Like New', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 18, name: 'Fevicol', category: 'Art & Craft', sub: 'Craft', description: 'All-purpose white craft adhesive bottle.', price: 40, original: 50, condition: 'Like New', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 37, name: 'Sunscreen', category: 'Beauty & Care', sub: 'Sunscreen', description: 'Lightweight matte SPF 50 sunscreen for daily campus walks.', price: 250, original: 312, condition: 'New', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 43, name: 'Breadboard', category: 'Engineering & Lab', sub: 'Breadboard', description: '830-point solderless prototype breadboard for circuits.', price: 90, original: 112, condition: 'Good', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 47, name: 'Skipping Rope', category: 'Sports & Fitness', sub: 'Skipping Rope', description: 'Adjustable tangle-free speed jump rope for daily cardio.', price: 120, original: 150, condition: 'Good', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 48, name: 'Photo Frame', category: 'Gifts & Others', sub: 'Photo Frame', description: 'Elegant desk photo frame for college memories.', price: 180, original: 225, condition: 'Used', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 49, name: 'Gift Box', category: 'Gifts & Others', sub: 'Gift Box', description: 'Aesthetic ribbon-tied gift box for birthdays and farewells.', price: 100, original: 125, condition: 'New', college: 'Demo College', quantity: 5, seller: 'Demo data' },
  { id: 50, name: 'Greeting Card', category: 'Gifts & Others', sub: 'Greeting Card', description: 'Hand-crafted greeting card with envelope.', price: 40, original: 50, condition: 'Like New', college: 'Demo College', quantity: 5, seller: 'Demo data' },
];
