/**
 * One-off, idempotent repair: replaces the removed Unsplash photo
 * (photo-1531482615303-582994bc5e2b, HTTP 404) in already-seeded MongoDB
 * documents with a verified replacement. Only the `image` field of
 * the affected studio and the denormalised `studioImage` on its bookings
 * are touched; no records are created or deleted.
 */
import { loadServerEnv } from '../src/config/env.js';
loadServerEnv();

import { connectDatabase, closeDatabase } from '../src/config/database.js';

const BROKEN_ID = 'photo-1531482615303-582994bc5e2b';
const REPLACEMENT_URL =
  'https://images.unsplash.com/photo-1530124566582-a618bc2615dc?q=80&w=1200&auto=format&fit=crop';

async function main() {
  const db = await connectDatabase();
  try {
    const studios = await db
      .collection('studios')
      .updateMany(
        { image: { $regex: BROKEN_ID } },
        { $set: { image: REPLACEMENT_URL } }
      );
    const gallery = await db
      .collection('studios')
      .updateMany(
        { gallery: { $regex: BROKEN_ID } },
        // $set with arrayFilters replaces only the matching element(s).
        [
          {
            $set: {
              gallery: {
                $map: {
                  input: { $ifNull: ['$gallery', []] },
                  as: 'g',
                  in: {
                    $cond: [
                      { $regexMatch: { input: '$$g', regex: 'photo-1531482615303-582994bc5e2b' } },
                      'https://images.unsplash.com/photo-1530124566582-a618bc2615dc?q=80&w=1200&auto=format&fit=crop',
                      '$$g',
                    ],
                  },
                },
              },
            },
          },
        ]
      );
    const bookings = await db
      .collection('bookings')
      .updateMany(
        { studioImage: { $regex: BROKEN_ID } },
        { $set: { studioImage: REPLACEMENT_URL } }
      );
    console.log(
      `Repaired broken Unsplash image: studios updated=${studios.modifiedCount}, galleries updated=${gallery.modifiedCount}, bookings updated=${bookings.modifiedCount}`
    );
  } finally {
    await closeDatabase();
  }
}

main().catch((err) => {
  console.error(`Failed: ${err.message}`);
  process.exit(1);
});
