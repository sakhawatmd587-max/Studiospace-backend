import { seedStudios, buildSeedBookings } from '../data/seed.js';

/**
 * Idempotent demo-data seeding for MongoDB-backed repositories.
 *
 * Rules (see Task 3 brief):
 * - Studios are inserted ONLY when the studios collection is empty.
 * - Bookings are inserted ONLY when the bookings collection is empty AND
 *   every studio they reference exists.
 * - Existing documents are never deleted, overwritten, or duplicated;
 *   calling this on every startup is safe. Seed ids are stable strings,
 *   which are also the MongoDB _id values, so a duplicate insert would
 *   fail loudly rather than create a copy.
 * - Callers decide whether seeding runs at all (SEED_DEMO_DATA=true in
 *   the server entry point). This function itself never enables it.
 *
 * Works against any repository pair with the standard async/sync
 * create/count/findById interface (Mongo repositories in production).
 */
async function seedDemoDataIfEmpty({ studioRepository, bookingRepository }) {
  const summary = {
    studiosSeeded: 0,
    bookingsSeeded: 0,
    studiosSkippedExisting: false,
    bookingsSkippedExisting: false,
    bookingsSkippedMissingStudios: false,
  };

  const studioCount = await studioRepository.count();
  if (studioCount > 0) {
    summary.studiosSkippedExisting = true;
  } else {
    for (const studio of seedStudios) {
      await studioRepository.create(structuredClone(studio));
      summary.studiosSeeded += 1;
    }
  }

  const bookingCount = await bookingRepository.count();
  if (bookingCount > 0) {
    summary.bookingsSkippedExisting = true;
    return summary;
  }

  const seedBookings = buildSeedBookings(seedStudios);
  const referencedIds = [...new Set(seedBookings.map((b) => b.studioId))];
  for (const studioId of referencedIds) {
    // eslint-disable-next-line no-await-in-loop -- sequential seeding is intentional and tiny
    const studio = await studioRepository.findById(studioId);
    if (!studio) {
      summary.bookingsSkippedMissingStudios = true;
      return summary;
    }
  }

  for (const booking of seedBookings) {
    // eslint-disable-next-line no-await-in-loop -- sequential seeding is intentional and tiny
    await bookingRepository.create(structuredClone(booking));
    summary.bookingsSeeded += 1;
  }

  return summary;
}

export { seedDemoDataIfEmpty };
