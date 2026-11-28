import { TvShowIdCache } from "~src/parsers/ktuvit/tvShowIdCache";
import { randomUUID as uuid } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import path from "node:path";

export const PERSISTENT_CACHE_DIR: string = path.resolve(__dirname, "..", "..", "resources", "cache", "persistent");
export const TRANSIENT_CACHE_DIR: string = path.resolve(__dirname, "..", "..", "resources", "cache", "transient");

describe("test tvShowId cache", () => {
    it("Test - not found", async () => {
        const mockFetch = jest.fn(async () => undefined);
        const tvShowIdCache: TvShowIdCache = new TvShowIdCache(uuid(), TRANSIENT_CACHE_DIR);
        const tvShowId = await tvShowIdCache.getTvShowId("TV SHOW 1", mockFetch);
        expect(tvShowId).toBeUndefined();
        expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("Test - found", async () => {
        const mockFetch = jest.fn(async () => "tvShowId1");
        const tvShowIdCache: TvShowIdCache = new TvShowIdCache(uuid(), TRANSIENT_CACHE_DIR);
        const tvShowId1st = await tvShowIdCache.getTvShowId("TV SHOW 1", mockFetch);
        const tvShowId2nd = await tvShowIdCache.getTvShowId("TV SHOW 1", mockFetch);
        expect(tvShowId1st).toBe("tvShowId1");
        expect(tvShowId2nd).toBe("tvShowId1");
        expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("Test - fetch throws error", async () => {
        const mockFetch = jest.fn(async () => {
            throw new Error("network failure"); 
        });
        const tvShowIdCache: TvShowIdCache = new TvShowIdCache(uuid(), TRANSIENT_CACHE_DIR);
        const tvShowId = await tvShowIdCache.getTvShowId("TV SHOW ERROR", mockFetch);
        expect(tvShowId).toBeUndefined();
        expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("Test - a fetched ID is saved in the given folder and survives a reload", async () => {
        const tmpDir: string = fs.mkdtempSync(path.join(os.tmpdir(), "ktuvit-cache-test-"));
        try {
            const id: string = uuid();
            const fetchOnce = jest.fn(async () => "savedId1");
            await new TvShowIdCache(id, tmpDir).getTvShowId("TV SHOW 1", fetchOnce);
            expect(fs.existsSync(path.join(tmpDir, id))).toBe(true);

            const fetchAgain = jest.fn(async () => "otherId");
            const reloaded = await new TvShowIdCache(id, tmpDir).getTvShowId("TV SHOW 1", fetchAgain);
            expect(reloaded).toBe("savedId1");
            expect(fetchAgain).not.toHaveBeenCalled();
        }
        finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    it("Test persistence", async () => {
        const id: string = "1e369381-ec96-47ef-b9cc-48d13f570441";
        const mockFetch = jest.fn(async () => "tvShowId1");
        const tvShowIdCache: TvShowIdCache = new TvShowIdCache(id, PERSISTENT_CACHE_DIR);
        await tvShowIdCache.getTvShowId("TV SHOW 1", mockFetch);
        expect(mockFetch).not.toHaveBeenCalled();
    });
});
