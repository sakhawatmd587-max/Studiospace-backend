function futureDate(daysFromNow) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return d.toISOString().slice(0, 10);
}

function validStudioPayload(overrides = {}) {
  return {
    title: 'Test Creative Studio',
    category: 'Photo Studio',
    hourlyRate: 50,
    securityDeposit: 100,
    maxCapacity: 8,
    location: 'Austin, TX',
    address: '100 Test Street, Austin, TX 78701',
    image: 'https://images.unsplash.com/photo-1493863641943-9b68992a8d07?q=80&w=1200',
    gallery: [
      'https://images.unsplash.com/photo-1502920917128-1aa500764cbd?q=80&w=1200',
    ],
    amenities: ['Studio strobes', 'High-speed Wi-Fi'],
    overview:
      'A bright test studio for portraits and product shoots with reliable lighting and a comfortable client area.',
    ownerName: 'Test Owner',
    ownerEmail: 'owner@testing.example.com',
    ...overrides,
  };
}

function validBookingPayload(studioId, overrides = {}) {
  return {
    studioId,
    customerName: 'Test Customer',
    customerEmail: 'customer@example.com',
    bookingDate: futureDate(10),
    startTime: '10:00',
    endTime: '12:00',
    ...overrides,
  };
}

// Minimal 1x1 PNG-ish payload: multer/ImgBB stubbing only cares about the
// declared mime type and that a buffer exists (no real decoding happens).
const PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489' +
    '0000000a49444154789c63c0f00f00020001d78b8c0000000049454e44ae426082',
  'hex'
);

export { futureDate, validStudioPayload, validBookingPayload, PNG_BUFFER };
