import { decodeTrack, logger, sendErrorResponse } from '../utils.js';
/**
 * Missing encoded track error message.
 */
const MISSING_ENCODED_TRACK_MESSAGE = 'Missing encodedTrack query parameter for lyrics.';
/**
 * Reads the required `encodedTrack` query string parameter.
 *
 * @param parsedUrl - Parsed request URL.
 * @returns Encoded track token or `undefined` when absent.
 */
function getEncodedTrackFromQuery(parsedUrl) {
    const raw = parsedUrl.searchParams.get('encodedTrack')?.trim();
    return raw ? raw.replace(/ /g, '+') : undefined;
}
/**
 * Reads the optional `language` query string parameter.
 *
 * @param parsedUrl - Parsed request URL.
 * @returns Target language code or `undefined` when absent.
 */
function getLanguageFromQuery(parsedUrl) {
    return parsedUrl.searchParams.get('language')?.trim() || undefined;
}
/**
 * Reads the optional `source` query string parameter.
 *
 * @param parsedUrl - Parsed request URL.
 * @returns Requested lyrics provider name or `undefined` when absent.
 */
function getSourceFromQuery(parsedUrl) {
    return parsedUrl.searchParams.get('source')?.trim() || undefined;
}
/**
 * Reads the optional `type` query string parameter.
 *
 * @param parsedUrl - Parsed request URL.
 * @returns Normalized lyrics request type (`onlyCaptions` or `lyrics`), or `undefined` when absent.
 */
export function getTypeFromQuery(parsedUrl) {
    const raw = parsedUrl.searchParams.get('type')?.trim().toLowerCase();
    if (raw === 'onlycaptions' || raw === 'captions')
        return 'onlyCaptions';
    if (raw === 'lyrics')
        return 'lyrics';
    return undefined;
}
/**
 * Builds a strongly typed runtime view for the lyrics endpoint.
 *
 * @param nodelink - Router-facing runtime instance.
 * @returns Runtime compatible with the lyrics endpoint, or `null` when the
 * required manager fields are unavailable.
 */
export function getLoadLyricsRuntime(nodelink) {
    const runtime = nodelink;
    const hasSourceWorker = Boolean(runtime.sourceWorkerManager &&
        typeof runtime.sourceWorkerManager.delegate === 'function');
    const hasWorkerManager = Boolean(runtime.workerManager &&
        typeof runtime.workerManager.execute === 'function');
    const hasLyrics = Boolean(runtime.lyrics && typeof runtime.lyrics.loadLyrics === 'function');
    if (!hasSourceWorker && !hasWorkerManager && !hasLyrics) {
        return null;
    }
    return runtime;
}
/**
 * Handles requests for the lyrics loading endpoint.
 *
 * @param nodelink - Router-facing NodeLink runtime.
 * @param req - Incoming HTTP request.
 * @param res - Outgoing HTTP response.
 * @param sendResponse - Helper responsible for JSON serialization and headers.
 * @param parsedUrl - Parsed request URL.
 * @returns Promise that resolves once the response has been written.
 */
async function handler(nodelink, req, res, sendResponse, parsedUrl) {
    const runtime = getLoadLyricsRuntime(nodelink);
    if (!runtime) {
        sendErrorResponse(req, res, 500, 'Internal Server Error', 'Lyrics runtime contract is incomplete.', parsedUrl.pathname, true);
        return;
    }
    const encodedTrack = getEncodedTrackFromQuery(parsedUrl);
    const language = getLanguageFromQuery(parsedUrl);
    const source = getSourceFromQuery(parsedUrl);
    const type = getTypeFromQuery(parsedUrl);
    if (!encodedTrack) {
        logger('warn', 'Lyrics', MISSING_ENCODED_TRACK_MESSAGE);
        sendErrorResponse(req, res, 400, 'Bad Request', MISSING_ENCODED_TRACK_MESSAGE, parsedUrl.pathname);
        return;
    }
    try {
        const decodedTrack = decodeTrack(encodedTrack);
        logger('debug', 'Lyrics', `Request to load lyrics for: ${decodedTrack.info.title}${language ? ` (Lang: ${language})` : ''}${source ? ` (Source: ${source})` : ''}${type ? ` (Type: ${type})` : ''}`);
        if (runtime.sourceWorkerManager) {
            const delegated = runtime.sourceWorkerManager.delegate(req, res, 'loadLyrics', {
                decodedTrackInfo: decodedTrack.info,
                language,
                source,
                type
            });
            if (delegated) {
                return;
            }
        }
        let lyricsData;
        if (runtime.workerManager) {
            const worker = runtime.workerManager.getBestWorker();
            lyricsData = await runtime.workerManager.execute(worker, 'loadLyrics', {
                decodedTrackInfo: decodedTrack.info,
                language,
                source,
                type
            });
        }
        else if (runtime.lyrics) {
            lyricsData = await runtime.lyrics.loadLyrics(decodedTrack, language, undefined, source, type);
        }
        else {
            sendErrorResponse(req, res, 500, 'Internal Server Error', 'Lyrics runtime is not available.', parsedUrl.pathname, true);
            return;
        }
        sendResponse(req, res, lyricsData, 200);
    }
    catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Failed to load lyrics.';
        logger('error', 'Lyrics', 'Failed to load lyrics:', error);
        sendErrorResponse(req, res, 500, 'Internal Server Error', errorMessage, parsedUrl.pathname, true);
    }
}
/**
 * Route module definition for the lyrics loading endpoint.
 */
const loadLyricsRoute = {
    handler
};
export default loadLyricsRoute;
