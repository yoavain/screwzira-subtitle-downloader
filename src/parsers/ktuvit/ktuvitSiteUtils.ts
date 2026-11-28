import type { Subtitle } from "~src/parsers/commonParser";
import type { GetMovieResponse } from "~src/parsers/ktuvit/ktuvitParser";

export const parseId = (queryBody: string, name: string, year?: number): string => {
    const results: GetMovieResponse[] = queryBody && JSON.parse(queryBody).Films;
    if (Array.isArray(results)) {
        return results.find((result: GetMovieResponse) => result.EngName?.toLowerCase() === name.toLowerCase() && (!year || result.ReleaseDate === year))?.ID;
    }
};

// Every Ktuvit ID seen so far is 32 hex digits. A strict shape rejects a series name written by mistake.
const BARE_ID_REGEX = /^[0-9a-f]{32}$/i;

/**
 * Takes a Ktuvit ID from a config value: either the bare ID, or the page URL
 * (`https://www.ktuvit.me/MovieInfo.aspx?ID=...`). Returns undefined when neither applies.
 */
export const parseIdOverride = (value: unknown): string | undefined => {
    if (typeof value !== "string") {
        return undefined;
    }
    const trimmed = value.trim();
    if (BARE_ID_REGEX.test(trimmed)) {
        return trimmed;
    }
    let url: URL;
    try {
        url = new URL(trimmed);
    }
    catch {
        return undefined;
    }
    for (const [key, id] of url.searchParams) {
        if (key.toLowerCase() === "id" && BARE_ID_REGEX.test(id)) {
            return id;
        }
    }
    return undefined;
};

export const parseSubtitles = (pageBody: string): Subtitle[] => {
    const subsSplitRegex = new RegExp("<tr>(.+?)</tr>", "mgs");
    const subtitleSections: RegExpMatchArray = pageBody.match(subsSplitRegex);
    return subtitleSections?.reduce((acc: Subtitle[], part: string) => {
        const parseSubRegex = new RegExp("<div style=\"float.+?>\\s+(.+?)<br />.+?data-subtitle-id=\"(.+?)\"", "mgs");
        const parsedSubtitleInfo = parseSubRegex.exec(part);
        if (parsedSubtitleInfo && parsedSubtitleInfo.length >= 3) {
            acc.push({
                name: parsedSubtitleInfo[1],
                id: parsedSubtitleInfo[2]
            });
        }
        return acc;
    }, []);
};

export const parseDownloadIdentifier = (queryBody: string): string => {
    return queryBody && JSON.parse(queryBody).DownloadIdentifier;
};

// Ktuvit answers a failed download with HTTP 200 and this message as the whole body:
// "הבקשה לא נמצאה, נא לנסות להוריד את הקובץ בשנית" ("request not found, try downloading again")
const DOWNLOAD_REQUEST_NOT_FOUND_MESSAGE = "הבקשה לא נמצאה";
const MAX_ERROR_PAGE_BYTES = 1024;

export const isDownloadErrorPage = (body: Buffer): boolean => {
    return body.length === 0 ||
        (body.length <= MAX_ERROR_PAGE_BYTES && body.toString("utf-8").includes(DOWNLOAD_REQUEST_NOT_FOUND_MESSAGE));
};
