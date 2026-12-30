import { entityToDocument, documentToEntity, escapeRegExp } from './mongoMapping.js';
import { COLLECTIONS } from '../config/database.js';

/**
 * MongoDB-backed studio repository.
 *
 * Implements the same interface as InMemoryStudioRepository
 * (create / findById / findAll / findByOwnerEmail / update / remove / count),
 * but every method is async because the official driver is promise-based.
 * Services await these methods; with the in-memory repository the same
 * `await` calls resolve immediately, so HTTP behaviour is identical.
 *
 * @param {import('mongodb').Db} db - connected database (from config/database)
 */
class MongoStudioRepository {
  constructor(db) {
    if (!db) throw new Error('MongoStudioRepository requires a connected MongoDB Db');
    this.db = db;
  }

  get collection() {
    return this.db.collection(COLLECTIONS.studios);
  }

  async create(studio) {
    const document = entityToDocument(studio);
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

  async findByOwnerEmail(ownerEmail) {
    const exact = new RegExp(`^${escapeRegExp(String(ownerEmail).trim())}$`, 'i');
    const docs = await this.collection.find({ ownerEmail: exact }).toArray();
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
}

export default MongoStudioRepository;
