/**
 * Consistent JSON envelope used by every endpoint:
 *   { success, message, data, pagination? , errors? }
 * `data` is the resource / list. Lists also carry `meta`-style pagination
 * info at the top level so a frontend never has to guess the shape.
 */
function sendSuccess(res, statusCode, message, data, extra = {}) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    ...extra,
  });
}

function sendList(res, message, items, pagination) {
  return res.status(200).json({
    success: true,
    message,
    data: items,
    pagination,
    // Convenience mirrors for simple frontend consumers.
    total: pagination.total,
    page: pagination.page,
    totalPages: pagination.totalPages,
  });
}

export { sendSuccess, sendList };
