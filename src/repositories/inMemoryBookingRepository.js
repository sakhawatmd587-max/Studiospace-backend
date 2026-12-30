/**
 * In-memory booking repository (tests / isolated fixtures).
 *
 * Production uses MongoBookingRepository; this adapter is retained for
 * automated tests that inject it explicitly. Data lives in process
 * memory only and resets on restart.
 */
class InMemoryBookingRepository {
  constructor(seedBookings = []) {
    this.bookings = new Map();
    for (const booking of seedBookings) {
      this.bookings.set(booking.id, structuredClone(booking));
    }
  }

  create(booking) {
    this.bookings.set(booking.id, structuredClone(booking));
    return structuredClone(booking);
  }

  findById(id) {
    const booking = this.bookings.get(id);
    return booking ? structuredClone(booking) : null;
  }

  findAll() {
    return [...this.bookings.values()].map((b) => structuredClone(b));
  }

  update(id, changes) {
    const existing = this.bookings.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...structuredClone(changes), id: existing.id };
    this.bookings.set(id, updated);
    return structuredClone(updated);
  }

  remove(id) {
    return this.bookings.delete(id);
  }

  count() {
    return this.bookings.size;
  }
}

export default InMemoryBookingRepository;
