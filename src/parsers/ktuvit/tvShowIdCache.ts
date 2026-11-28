import { FlatCache } from "flat-cache";
import type { LoggerInterface } from "~src/logger";

export type FetchFunction = () => Promise<string>

export class TvShowIdCache {
    private readonly cache: FlatCache;
    private readonly logger: LoggerInterface;

    constructor(id: string, cacheDir: string, logger?: LoggerInterface) {
        this.logger = logger;
        // The location must go to the constructor. load(id, dir) only reads from that path:
        // save() would still write to the default "<cwd>/.cache/cache1".
        const cache = new FlatCache({ cacheId: id, cacheDir });
        // FlatCache reports a failed load or save only as an event
        cache.on("error", (error: unknown) => this.logger?.warn(`TvShowIdCache error: ${error}`));
        cache.load();
        this.cache = cache;
        this.logger?.info(`Initialized TvShowIdCache with id ${id} and cache dir ${cacheDir}`);
    }

    async getTvShowId(tvShowName: string, fetchFunction: FetchFunction): Promise<string> {
        let tvShowId: string = this.cache.getKey(tvShowName) as string;
        if (tvShowId) {
            this.logger?.info(`Got TV show id from cache for ${tvShowName}`);
            return tvShowId;
        }
        try {
            tvShowId = await fetchFunction();
            if (tvShowId) {
                this.logger?.info(`Fetched TV show id for ${tvShowName}`);
                this.cache.setKey(tvShowName, tvShowId);
                this.cache.save(true);
            }
        }
        catch (e) {
            this.logger?.warn(`Failed to fetch TV show id for cache: ${e}`);
        }
        return tvShowId;
    }
}