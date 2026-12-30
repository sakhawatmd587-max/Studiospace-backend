/**
 * Development seed data for the in-memory repositories.
 *
 * This is intentionally kept in its own module so it can later be replaced
 * by MongoDB queries / a real database seed without touching the
 * repositories, services or controllers.
 *
 * Ids are deterministic ("seed-studio-1", ...) so the demo data is easy to
 * reference manually while developing.
 */

function daysAgoISO(days, hour = 10) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function daysFromNowISO(days, hour = 10) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function dateOnlyFromNow(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const img = (id) =>
  `https://images.unsplash.com/${id}?q=80&w=1200&auto=format&fit=crop`;

function review(id, author, rating, comment, daysAgo) {
  return { id, author, rating, comment, createdAt: daysAgoISO(daysAgo, 12) };
}

const seedStudios = [
  {
    id: 'seed-studio-1',
    title: 'Lumina Daylight Photo Studio',
    category: 'Photo Studio',
    hourlyRate: 65,
    securityDeposit: 200,
    maxCapacity: 12,
    location: 'Austin, TX',
    address: '214 E 6th Street, Austin, TX 78701',
    image: img('photo-1598488035139-bdbb2231ce04'),
    gallery: [
      img('photo-1493863641943-9b68992a8d07'),
      img('photo-1502920917128-1aa500764cbd'),
      img('photo-1598488035139-bdbb2231ce04'),
    ],
    amenities: [
      'North-facing windows',
      'Studio strobes and softboxes',
      'Seamless paper backdrop (white & grey)',
      'Changing room',
      'High-speed Wi-Fi',
      'Coffee and lounge area',
    ],
    overview:
      'A bright, north-facing daylight studio in downtown Austin built for portraits, product photography and small commercial shoots. The main cyc wall seats up to twelve people comfortably, strobes and modifiers are included in the hourly rate, and a private changing corner plus client lounge keep cast and crew comfortable between setups.',
    ownerName: 'Maya Chen',
    ownerEmail: 'maya@lumina.studio',
    rating: 4.9,
    reviews: [
      review('seed-review-1', 'Jordan Ellis', 5, 'The window light at 9am is unmatched. Staff helped us set the backdrop in ten minutes flat.', 21),
      review('seed-review-2', 'Priya Nair', 5, 'Clean, spacious and the strobes are reliable. Booked again for next month.', 9),
    ],
    createdAt: daysAgoISO(45, 9),
  },
  {
    id: 'seed-studio-2',
    title: 'IronFrame Film Stage',
    category: 'Film Stage',
    hourlyRate: 180,
    securityDeposit: 1500,
    maxCapacity: 40,
    location: 'Los Angeles, CA',
    address: '5800 W Jefferson Blvd, Los Angeles, CA 90016',
    image: img('photo-1485846234645-a62644f84728'),
    gallery: [
      img('photo-1478720568477-152d9b164e26'),
      img('photo-1485846234645-a62644f84728'),
      img('photo-1516035069371-29a1b244cc32'),
    ],
    amenities: [
      '12m x 9m cyc stage',
      'Sound-treated walls',
      '3-phase power',
      'Lighting grid with tungsten and LED fixtures',
      'Production office',
      'Loading dock',
      'Catering area',
    ],
    overview:
      'A purpose-built film stage near Culver City with a full cyc wall, sound-treated envelope and a lighting grid stocked with tungsten and LED fixtures. Large rolling doors accept grip trucks directly onto the stage, and the attached production office and holding area make it practical for features, commercials and music videos.',
    ownerName: 'Daniel Brooks',
    ownerEmail: 'daniel@ironframe.losangeles',
    rating: 4.8,
    reviews: [
      review('seed-review-3', 'Sofia Marino', 5, 'We shot a two-day commercial here. Power never tripped and the dock made load-in painless.', 30),
      review('seed-review-4', 'Marcus Webb', 4, 'Great stage, would love one more makeup station, but the crew was fantastic.', 14),
    ],
    createdAt: daysAgoISO(38, 11),
  },
  {
    id: 'seed-studio-3',
    title: 'The Mic Drop Podcast Lounge',
    category: 'Podcast Lounge',
    hourlyRate: 35,
    securityDeposit: 100,
    maxCapacity: 6,
    location: 'Chicago, IL',
    address: '845 W Fulton Market, Chicago, IL 60661',
    image: img('photo-1590602847861-f357a9332bbc'),
    gallery: [
      img('photo-1478737270239-2f02b77fc618'),
      img('photo-1590602847861-f357a9332bbc'),
    ],
    amenities: [
      'Four Shure SM7B microphones',
      'Rodecaster Pro desk',
      'Acoustically treated lounge',
      '4K multi-cam video podcast setup',
      'Live-stream ready',
      'Guest green room',
    ],
    overview:
      'A cosy, couch-style podcast lounge in Fulton Market designed for conversation shows and video podcasts. Four broadcast microphones, a Rodecaster desk and a three-camera 4K setup are included, and the engineer on site balances levels so hosts can focus on the conversation.',
    ownerName: 'Andre Thompson',
    ownerEmail: 'andre@micdropchicago.com',
    rating: 4.7,
    reviews: [
      review('seed-review-5', 'Lena Park', 5, 'Our video podcast finally looks professional. Sound treatment is excellent.', 18),
      review('seed-review-6', 'Tom Alvarez', 4, 'Easy booking and the engineer was a big help for our first video episode.', 6),
    ],
    createdAt: daysAgoISO(32, 14),
  },
  {
    id: 'seed-studio-4',
    title: 'Velvet Room Music Suite',
    category: 'Music Suite',
    hourlyRate: 55,
    securityDeposit: 250,
    maxCapacity: 8,
    location: 'Nashville, TN',
    address: '1101 17th Avenue South, Nashville, TN 37212',
    image: img('photo-1598488035139-bdbb2231ce04'),
    gallery: [
      img('photo-1511379938547-c1f69419868d'),
      img('photo-1520523839897-bd0b52f945a0'),
    ],
    amenities: [
      'Yamaha grand piano',
      'Pro Tools and Logic rig',
      'Neumann vocal microphone',
      'Isolation booth',
      'Backline available on request',
      'Lounge and writing room',
    ],
    overview:
      'A songwriter-friendly music suite on Music Row centred around a tuned Yamaha grand and a professional vocal chain. The live room, isolation booth and writing lounge are acoustically separated, making it easy to demo songs, record vocals or hold intimate co-writing sessions.',
    ownerName: 'Hannah Cole',
    ownerEmail: 'hannah@velvetroomnashville.com',
    rating: 4.9,
    reviews: [
      review('seed-review-7', 'Ethan Wright', 5, 'Recorded three demos in an afternoon. The piano is beautifully maintained.', 25),
      review('seed-review-8', 'Alicia Gomez', 5, 'Lovely room and Hannah brings coffee while you work. Highly recommended.', 11),
    ],
    createdAt: daysAgoISO(28, 10),
  },
  {
    id: 'seed-studio-5',
    title: "Maker's Quarter Workshop",
    category: 'Workshop',
    hourlyRate: 40,
    securityDeposit: 150,
    maxCapacity: 20,
    location: 'Portland, OR',
    address: '918 SE Ankeny Street, Portland, OR 97214',
    image: img('photo-1530124566582-a618bc2615dc'),
    gallery: [
      img('photo-1524758631624-e2822e304c36'),
      img('photo-1497366216548-37526070297c'),
    ],
    amenities: [
      'Movable workbenches',
      'Whiteboard walls',
      'Projector and screen',
      'Tool library access',
      'Bike parking',
      'Kitchenette',
    ],
    overview:
      'A flexible maker workshop in Portland with movable workbenches, a wall of whiteboards and a stocked tool library. It suits furniture builds, prototyping sprints and small team workshops, and the open floor plan reconfigures in minutes from classroom to studio crit layout.',
    ownerName: 'Sam Okafor',
    ownerEmail: 'sam@makersquarter.portland',
    rating: 4.6,
    reviews: [
      review('seed-review-9', 'Nina Petrova', 5, 'Ran a two-day prototyping workshop here. Staff moved benches exactly as we needed.', 16),
      review('seed-review-10', 'Chris Dalton', 4, 'Great light and plenty of space. The tool library saved our build.', 4),
    ],
    createdAt: daysAgoISO(24, 8),
  },
  {
    id: 'seed-studio-6',
    title: 'Golden Hour Photo Studio',
    category: 'Photo Studio',
    hourlyRate: 50,
    securityDeposit: 150,
    maxCapacity: 10,
    location: 'Denver, CO',
    address: '3400 Blake Street, Denver, CO 80205',
    image: img('photo-1493863641943-9b68992a8d07'),
    gallery: [
      img('photo-1502920917128-1aa500764cbd'),
      img('photo-1554048612-b6a482bc67e5'),
    ],
    amenities: [
      'West-facing sunset windows',
      'Continuous LED panels',
      'Backdrop stand collection',
      'Steamer and wardrobe rail',
      'Client seating area',
    ],
    overview:
      'Golden Hour is a west-facing studio in RiNo made for warm evening light, engagement sessions and creator portfolios. Continuous LEDs supplement the sunset windows, and a wardrobe rail with steamer keeps garments shoot-ready.',
    ownerName: 'Maya Chen',
    ownerEmail: 'maya@lumina.studio',
    rating: 4.7,
    reviews: [
      review('seed-review-11', 'Grace Liu', 5, 'The sunset through those windows is unreal. Zero filters needed.', 12),
      review('seed-review-12', 'Ben Hartley', 4, 'A comfortable set and responsive host. Parking fills up early on weekends.', 3),
    ],
    createdAt: daysAgoISO(20, 13),
  },
  {
    id: 'seed-studio-7',
    title: 'Stage 9 Film Stage',
    category: 'Film Stage',
    hourlyRate: 145,
    securityDeposit: 1200,
    maxCapacity: 35,
    location: 'Atlanta, GA',
    address: '1050 Pine Street NE, Atlanta, GA 30309',
    image: img('photo-1478720568477-152d9b164e26'),
    gallery: [
      img('photo-1485846234645-a62644f84728'),
      img('photo-1517604931442-7e0c8ed2963c'),
    ],
    amenities: [
      'Black box stage',
      'Overhead softbox rig',
      'Green room and holding',
      'Grip package available',
      'Secure overnight storage',
    ],
    overview:
      'Stage 9 is a black-box film stage in Midtown Atlanta optimised for controlled lighting, interviews and product films. The overhead softbox rig lights large sets evenly, and secure overnight storage means multi-day shoots can leave the set standing.',
    ownerName: 'Daniel Brooks',
    ownerEmail: 'daniel@ironframe.losangeles',
    rating: 4.8,
    reviews: [
      review('seed-review-13', 'Renee Carter', 5, 'Left the set up overnight without worry. The black box is truly light-tight.', 8),
    ],
    createdAt: daysAgoISO(15, 15),
  },
  {
    id: 'seed-studio-8',
    title: 'Soundproof Podcast Lounge',
    category: 'Podcast Lounge',
    hourlyRate: 45,
    securityDeposit: 100,
    maxCapacity: 5,
    location: 'Seattle, WA',
    address: '522 Harvard Avenue E, Seattle, WA 98102',
    image: img('photo-1478737270239-2f02b77fc618'),
    gallery: [
      img('photo-1590602847861-f357a9332bbc'),
      img('photo-1478737270239-2f02b77fc618'),
    ],
    amenities: [
      'Broadcast booths for two',
      'Sennheiser microphones',
      'Remote-guest ISDN line',
      'Video switching desk',
      'Tea and coffee service',
    ],
    overview:
      'A quiet Capitol Hill lounge built for interview podcasts and remote-guest recordings over ISDN. The booths are properly floated and treated, so city noise never reaches the microphones, and the video switcher handles two-camera framing live.',
    ownerName: 'Andre Thompson',
    ownerEmail: 'andre@micdropchicago.com',
    rating: 4.6,
    reviews: [
      review('seed-review-14', 'Omar Haddad', 4, 'Flawless remote interview with a guest in London. Very professional setup.', 7),
    ],
    createdAt: daysAgoISO(12, 9),
  },
  {
    id: 'seed-studio-9',
    title: 'Midnight Mastering Music Suite',
    category: 'Music Suite',
    hourlyRate: 70,
    securityDeposit: 300,
    maxCapacity: 6,
    location: 'Brooklyn, NY',
    address: '67 Meserole Street, Brooklyn, NY 11206',
    image: img('photo-1511379938547-c1f69419868d'),
    gallery: [
      img('photo-1520523839897-bd0b52f945a0'),
      img('photo-1508700115892-45ecd05ae2ad'),
    ],
    amenities: [
      'Mastering-grade monitoring',
      'Treated control room',
      'Vinyl cutting consultation',
      'Late-night access until 2am',
      'Producer lounge',
    ],
    overview:
      'A mastering-focused suite in Greenpoint with a treated control room and reference monitoring trusted by indie labels. Sessions can run until 2am, and the adjoining lounge gives artists a comfortable place to A/B mixes while revisions are rendered.',
    ownerName: 'Hannah Cole',
    ownerEmail: 'hannah@velvetroomnashville.com',
    rating: 4.8,
    reviews: [
      review('seed-review-15', 'Julie Fontaine', 5, 'My EP finally translates on every system. Worth every dollar.', 5),
    ],
    createdAt: daysAgoISO(9, 18),
  },
  {
    id: 'seed-studio-10',
    title: 'Community Craft Workshop',
    category: 'Workshop',
    hourlyRate: 30,
    securityDeposit: 100,
    maxCapacity: 16,
    location: 'Detroit, MI',
    address: '1444 Woodward Avenue, Detroit, MI 48226',
    image: img('photo-1452860606245-08befc0ff44b'),
    gallery: [
      img('photo-1561070791-2526d30994b5'),
      img('photo-1452860606245-08befc0ff44b'),
    ],
    amenities: [
      'Community tool wall',
      'Screen-printing setup',
      'Long communal tables',
      'Gallery corner for finished pieces',
      'Step-free access',
    ],
    overview:
      'A welcoming craft workshop downtown Detroit centred on long communal tables and an open tool wall. The space hosts screen-printing classes, repair nights and community builds, with a gallery corner where finished work can stay on display for a month.',
    ownerName: 'Sam Okafor',
    ownerEmail: 'sam@makersquarter.portland',
    rating: 4.5,
    reviews: [
      review('seed-review-16', 'Derek Sims', 4, 'Taught a sold-out print class here. Everything was set up before I arrived.', 2),
    ],
    createdAt: daysAgoISO(5, 9),
  },
];

function bookingFromStudio(id, studio, overrides) {
  const totalHours = overrides.totalHours;
  return {
    id,
    studioId: studio.id,
    studioTitle: studio.title,
    studioImage: studio.image,
    customerName: overrides.customerName,
    customerEmail: overrides.customerEmail,
    ownerEmail: studio.ownerEmail,
    bookingDate: overrides.bookingDate,
    startTime: overrides.startTime,
    endTime: overrides.endTime,
    totalHours,
    hourlyRate: studio.hourlyRate,
    securityDeposit: studio.securityDeposit,
    totalAmount: Math.round((totalHours * studio.hourlyRate + studio.securityDeposit) * 100) / 100,
    status: overrides.status,
    createdAt: overrides.createdAt,
  };
}

function buildSeedBookings(studios) {
  const byId = (id) => studios.find((s) => s.id === id);
  return [
    bookingFromStudio('seed-booking-1', byId('seed-studio-1'), {
      customerName: 'Jordan Ellis',
      customerEmail: 'jordan@example.com',
      bookingDate: dateOnlyFromNow(-2),
      startTime: '09:00',
      endTime: '12:00',
      totalHours: 3,
      status: 'Completed',
      createdAt: daysAgoISO(6, 11),
    }),
    bookingFromStudio('seed-booking-2', byId('seed-studio-2'), {
      customerName: 'Sofia Marino',
      customerEmail: 'sofia@example.com',
      bookingDate: dateOnlyFromNow(3),
      startTime: '08:00',
      endTime: '18:00',
      totalHours: 10,
      status: 'Confirmed',
      createdAt: daysAgoISO(2, 11),
    }),
    bookingFromStudio('seed-booking-3', byId('seed-studio-3'), {
      customerName: 'Lena Park',
      customerEmail: 'lena@example.com',
      bookingDate: dateOnlyFromNow(5),
      startTime: '14:00',
      endTime: '16:00',
      totalHours: 2,
      status: 'Pending',
      createdAt: daysAgoISO(1, 11),
    }),
    bookingFromStudio('seed-booking-4', byId('seed-studio-4'), {
      customerName: 'Ethan Wright',
      customerEmail: 'ethan@example.com',
      bookingDate: dateOnlyFromNow(7),
      startTime: '10:00',
      endTime: '13:00',
      totalHours: 3,
      status: 'Cancelled',
      createdAt: daysAgoISO(3, 11),
    }),
    bookingFromStudio('seed-booking-5', byId('seed-studio-5'), {
      customerName: 'Nina Petrova',
      customerEmail: 'nina@example.com',
      bookingDate: dateOnlyFromNow(1),
      startTime: '09:00',
      endTime: '17:00',
      totalHours: 8,
      status: 'Pending',
      createdAt: daysAgoISO(0, 11),
    }),
  ];
}

export {
  seedStudios,
  buildSeedBookings,
  // Exported for potential reuse / tests
  daysAgoISO,
  daysFromNowISO,
  dateOnlyFromNow,
};
