import { entityToDocument, documentToEntity } from './mongoMapping.js';
import { COLLECTIONS } from '../config/database.js';
import { parseTimeToMinutes, rangesOverlap } from '../utils/time.js';

function isTransactionUnsupportedError(err) {
  if (!err) return false;
  if (err.code === 20 || err.codeName === 'IllegalOperation') return true;
  return /transaction/i.test(err.message || '');
}

/**
 * MongoDB-backed booking repository.
 *
 * Same interface as InMemoryBookingRepository, plus two overlap-aware
 * helpers used by BookingService:
 * - findConfirmedBookingsForStudioDate(): indexed candidate lookup
 *   (studioId + bookingDate + status), overlap-filtered in JS.
 * - confirmBookingAtomically(): re-checks conflicts and flips the status
 *   to Confirmed inside a multi-document transaction when the deployment
 *   supports transactions (Atlas replica sets do), so two concurrent
 *   confirmations cannot both win the same slot. On deployments without
 *   transaction support (e.g. a standalone mongod) it safely falls back
 *   to the same check-then-update sequence, still re-checking conflicts.
 *
 * @param {import('mongodb').Db} db
 * @param {import('mongodb').MongoClient} [client] shared client (for sessions)
 */
class MongoBookingRepository {
  constructor(db, client) {
    if (!db) throw new Error('MongoBookingRepository requires a connected MongoDB Db');
    this.db = db;
    this.client = client || null;
  }

  get collection() {
    return this.db.collection(COLLECTIONS.bookings);
  }

  async create(booking) {
    const document = entityToDocument(booking);
    await this.collection.insertOne(document);
    return documentToEntity(document);
  }

  async findById(id) {
    const doc = await this.collection.findOne({ _id: id });
    return documentToEntity(doc);
  }

  async findAll() {
    const docs = await this.collection.find({}).toArray();
    return docs.map(documentToEntity);
  }

  async update(id, changes) {
    const { id: _ignoredId, _id: _ignoredMongoId, ...fields } = changes || {};
    if (Object.keys(fields).length === 0) {
      return this.findById(id);
    }
    const updated = await this.collection.findOneAndUpdate(
      { _id: id },
      { $set: structuredClone(fields) },
      { returnDocument: 'after' }
    );
    return documentToEntity(updated);
  }

  async remove(id) {
    const result = await this.collection.deleteOne({ _id: id });
    return result.deletedCount > 0;
  }

  async count() {
    return this.collection.countDocuments({});
  }

  /**
   * Confirmed bookings for one studio/date that overlap [startTime, endTime),
   * using the standard interval test: newStart < existingEnd && newEnd > existingStart.
   */
  async findConfirmedBookingsForStudioDate({ studioId, bookingDate, startTime, endTime, excludeBookingId }) {
    const newStart = parseTimeToMinutes(startTime);
    const newEnd = parseTimeToMinutes(endTime);
    if (Number.isNaN(newStart) || Number.isNaN(newEnd)) return [];

    const query = { studioId, bookingDate, status: 'Confirmed' };
    if (excludeBookingId) query._id = { $ne: excludeBookingId };

    const candidates = await this.collection.find(query).toArray();
    return candidates
      .map(documentToEntity)
      .filter((existing) =>
        rangesOverlap(
          newStart,
          newEnd,
          parseTimeToMinutes(existing.startTime),
          parseTimeToMinutes(existing.endTime)
        )
      );
  }

  /**
   * Atomically confirm a booking: inside one transaction, re-read the
   * booking, look for an overlapping Confirmed booking for the same
   * studio/date, and only then set status = 'Confirmed'.
   *
   * Returns one of:
   *   { booking }        - confirmed entity
   *   { conflict }       - overlapping confirmed booking entity
   *   { notFound: true } - booking no longer exists
   */
  async confirmBookingAtomically(booking) {
    const runCheckAndUpdate = async (session) => {
      const options = session ? { session } : {};
      const current = await this.collection.findOne({ _id: booking.id }, options);
      if (!current) return { notFound: true };

      const emailQuery = {
        studioId: booking.studioId,
        bookingDate: booking.bookingDate,
        status: 'Confirmed',
        _id: { $ne: booking.id },
      };
      const candidates = await this.collection.find(emailQuery, options).toArray();
      const newStart = parseTimeToMinutes(booking.startTime);
      const newEnd = parseTimeToMinutes(booking.endTime);
      const conflictDoc = candidates.find((existing) =>
        rangesOverlap(
          newStart,
          newEnd,
          parseTimeToMinutes(existing.startTime),
          parseTimeToMinutes(existing.endTime)
        )
      );
      if (conflictDoc) {
        return { conflict: documentToEntity(conflictDoc) };
      }

      const updated = await this.collection.findOneAndUpdate(
        { _id: booking.id },
        { $set: { status: 'Confirmed' } },
        { returnDocument: 'after', ...options }
      );
      return { booking: documentToEntity(updated) };
    };

    if (!this.client || typeof this.client.startSession !== 'function') {
      return runCheckAndUpdate(null);
    }

    const session = this.client.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        result = await runCheckAndUpdate(session);
      });
      return result;
    } catch (err) {
      if (isTransactionUnsupportedError(err)) {
        // Standalone mongod / deployment without transactions: the
        // check-then-update sequence still re-checks conflicts.
        return runCheckAndUpdate(null);
      }
      throw err;
    } finally {
      try {
        await session.endSession();
      } catch {
        /* ignore session cleanup errors */
      }
    }
  }
}

export default MongoBookingRepository;
