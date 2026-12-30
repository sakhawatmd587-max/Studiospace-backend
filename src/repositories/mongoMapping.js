/**
 * Mapping between API entities and MongoDB documents.
 *
 * Existing StudioSpace entities use stable string ids (seed ids like
 * "seed-studio-1" and UUIDs for new records), and the frontend routes are
 * /studios/:id and /studios/edit/:id. To stay fully compatible, the string
 * id is stored AS the document _id. On the way back, _id is renamed to id
 * and never leaked, so API responses keep their exact previous shape.
 */

function entityToDocument(entity) {
  const { id, ...rest } = entity;
  return { _id: id, ...rest };
}

function documentToEntity(doc) {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return { id: _id, ...structuredClone(rest) };
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export { entityToDocument, documentToEntity, escapeRegExp };
