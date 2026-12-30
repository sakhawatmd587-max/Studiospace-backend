/**
 * In-memory studio repository (tests / isolated fixtures).
 *
 * Production server startup uses MongoStudioRepository instead; this
 * adapter is retained so automated tests can inject an isolated,
 * seeded store without a database. Data lives in a Map in process
 * memory only and resets on restart — it is never selected as a silent
 * fallback when MongoDB is unavailable in production (see src/index.js).
 *
 * Implements the same interface as the MongoDB repository
 * (create / findById / findAll / update / remove). Returned objects are
 * deep clones so callers can never mutate stored state by accident.
 */
class InMemoryStudioRepository {
  constructor(seedStudios = []) {
    this.studios = new Map();
    for (const studio of seedStudios) {
      this.studios.set(studio.id, structuredClone(studio));
    }
  }

  create(studio) {
    this.studios.set(studio.id, structuredClone(studio));
    return structuredClone(studio);
  }

  findById(id) {
    const studio = this.studios.get(id);
    return studio ? structuredClone(studio) : null;
  }

  findAll() {
    return [...this.studios.values()].map((s) => structuredClone(s));
  }

  findByOwnerEmail(ownerEmail) {
    const needle = String(ownerEmail).toLowerCase();
    return this.findAll().filter(
      (s) => s.ownerEmail && s.ownerEmail.toLowerCase() === needle
    );
  }

  update(id, changes) {
    const existing = this.studios.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...structuredClone(changes), id: existing.id };
    this.studios.set(id, updated);
    return structuredClone(updated);
  }

  remove(id) {
    return this.studios.delete(id);
  }

  count() {
    return this.studios.size;
  }
}

export default InMemoryStudioRepository;
