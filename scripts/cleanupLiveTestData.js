/**
 * Removes ONLY the throwaway accounts created by live verification
 * (emails matching opencode-test-* / debug-*), their Better Auth
 * accounts/sessions, and any test studios/bookings they produced.
 * Seeded and real user data is never touched.
 */
import { loadServerEnv } from '../src/config/env.js';
loadServerEnv();

import { connectDatabase, closeDatabase } from '../src/config/database.js';

const TEST_EMAIL = /^(opencode-test-|debug-|browser-test-)/;

async function main() {
  const db = await connectDatabase();
  try {
    const users = await db.collection('user').find({ email: TEST_EMAIL }).toArray();
    const emails = users.map((u) => u.email);
    const ids = users.map((u) => u._id);
    console.log(`test users found: ${users.length}`);

    const studios = await db
      .collection('studios')
      .find({ ownerEmail: { $in: emails } })
      .toArray();
    const studioIds = studios.map((s) => s._id);
    console.log(`test studios found: ${studios.length}`);

    const bookings = await db
      .collection('bookings')
      .deleteMany({
        $or: [
          { customerEmail: { $in: emails } },
          { ownerEmail: { $in: emails } },
          { studioId: { $in: studioIds } },
        ],
      });
    const removedStudios = await db
      .collection('studios')
      .deleteMany({ _id: { $in: studioIds } });
    const removedAccounts = await db
      .collection('account')
      .deleteMany({ userId: { $in: ids } });
    const removedSessions = await db
      .collection('session')
      .deleteMany({ userId: { $in: ids } });
    const removedUsers = await db.collection('user').deleteMany({ _id: { $in: ids } });

    console.log(
      `deleted: bookings=${bookings.deletedCount}, studios=${removedStudios.deletedCount}, ` +
        `accounts=${removedAccounts.deletedCount}, sessions=${removedSessions.deletedCount}, users=${removedUsers.deletedCount}`
    );
    const counts = {
      studios: await db.collection('studios').countDocuments({}),
      bookings: await db.collection('bookings').countDocuments({}),
      users: await db.collection('user').countDocuments({}),
    };
    console.log(`remaining counts: ${JSON.stringify(counts)}`);
  } finally {
    await closeDatabase();
  }
}

main().catch((err) => {
  console.error(`Failed: ${err.message}`);
  process.exit(1);
});
