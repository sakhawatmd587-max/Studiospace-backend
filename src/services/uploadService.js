import ApiError from '../utils/ApiError.js';

const IMGBB_UPLOAD_URL = 'https://api.imgbb.com/1/upload';

/**
 * Real ImgBB upload integration.
 *
 * The API key is read from IMGBB_API_KEY at request time (via the injected
 * provider, defaulting to process.env) so tests and deployments can change
 * it without rebuilding the service. When no key is configured this throws
 * a clear 503 configuration error — it never pretends an upload succeeded.
 *
 * `fetchImpl` / `uploadUrl` are injectable for tests.
 */
class UploadService {
  constructor({
    apiKeyProvider = () => process.env.IMGBB_API_KEY,
    fetchImpl = (...args) => fetch(...args),
    uploadUrl = IMGBB_UPLOAD_URL,
  } = {}) {
    this.apiKeyProvider = apiKeyProvider;
    this.fetchImpl = fetchImpl;
    this.uploadUrl = uploadUrl;
  }

  async uploadImage({ buffer, mimetype, originalname }) {
    const apiKey = (this.apiKeyProvider() || '').trim();
    if (!apiKey) {
      throw ApiError.serviceUnavailable(
        'Image upload is not configured. Set the IMGBB_API_KEY environment variable on the server.'
      );
    }

    const formData = new FormData();
    const blob = new Blob([buffer], { type: mimetype || 'image/jpeg' });
    formData.append('image', blob, originalname || 'image.jpg');

    let response;
    try {
      response = await this.fetchImpl(
        `${this.uploadUrl}?key=${encodeURIComponent(apiKey)}`,
        { method: 'POST', body: formData }
      );
    } catch (err) {
      throw ApiError.serviceUnavailable(
        'Image upload failed: could not reach the ImgBB API',
        { cause: err.message }
      );
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    const data = payload && payload.data;
    if (!response.ok || !payload || payload.success === false || !data || !data.url) {
      const providerMessage =
        (payload && payload.error && payload.error.message) ||
        `ImgBB responded with HTTP ${response.status}`;
      throw new ApiError(502, `Image upload failed: ${providerMessage}`);
    }

    return {
      url: data.url,
      displayUrl: data.display_url || data.url,
      thumbUrl: data.thumb && data.thumb.url ? data.thumb.url : null,
      mediumUrl: data.medium && data.medium.url ? data.medium.url : null,
      deleteUrl: data.delete_url || null,
    };
  }
}

export default UploadService;
export { IMGBB_UPLOAD_URL };
