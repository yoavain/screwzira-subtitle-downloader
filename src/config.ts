import type { LoggerInterface } from "~src/logger";
import { isExistSync, readJsonSync, writeJsonSync } from "~src/fileUtils";
import { normalizeTitle } from "~src/stringUtils";
import { parseIdOverride } from "~src/parsers/ktuvit/ktuvitSiteUtils";

interface ReplacePairsInterface {
    [key: string]: string;
}

/** Series name -> Ktuvit series ID, or the series page URL that carries it. */
interface SeriesIdsInterface {
    [key: string]: string;
}

/**
 * Sync knobs. `syncEnabled` is deliberately absent: Flow B is entered by choosing
 * "Sync subtitle" on a .srt, which is both the request and the consent.
 */
export interface SyncConfig {
    referenceLanguages: string[];
    splitPenaltyMs: number;
    maxOffsetMs: number;
    minSegmentEntries: number;
    minConfidence: number;
}

interface ConfigurationInterface {
    logLevel: string;
    extensions: string[];
    replacePairs: ReplacePairsInterface;
    seriesIds: SeriesIdsInterface;
    languageCode: string;
    referenceLanguages: string[];
    splitPenaltyMs: number;
    maxOffsetMs: number;
    minSegmentEntries: number;
    minConfidence: number;
    checkEmbeddedSubtitles: boolean;
}

const defaultExtensions: string[] = ["mkv", "mp4", "avi"];
const defaultConf: ConfigurationInterface = {
    logLevel: "debug",
    extensions: defaultExtensions,
    replacePairs: {},
    seriesIds: {},
    languageCode: "Hebrew",
    referenceLanguages: ["fr", "en"],
    splitPenaltyMs: 7000,
    maxOffsetMs: 180_000,
    minSegmentEntries: 3,
    minConfidence: 0.25,
    checkEmbeddedSubtitles: false
};

export interface ConfigInterface {
    replaceTitleIfNeeded: (text: string) => string;
    getSeriesId: (series: string) => string | undefined;
    getLogLevel: () => string;
    getExtensions: () => string[];
    getLanguageCode: () => string;
    getSyncConfig: () => SyncConfig;
    getCheckEmbeddedSubtitles: () => boolean;
}

export class Config implements ConfigInterface {
    private readonly logLevel: string;
    private readonly logger: LoggerInterface;
    private readonly replacePairs: ReplacePairsInterface;
    private readonly seriesIds: Readonly<Record<string, string>>;
    private readonly extensions: string[];
    private readonly languageCode: string;
    private readonly syncConfig: SyncConfig;
    private readonly checkEmbeddedSubtitles: boolean;

    constructor(confFile: string, logger: LoggerInterface) {
        this.logger = logger;
        if (!isExistSync(confFile)) {
            writeJsonSync(confFile, defaultConf);
        }
        let conf: ConfigurationInterface;
        try {
            conf = readJsonSync(confFile);
        }
        catch (e) {
            this.logger.error("Configuration file corrupted. Using default.");
            conf = defaultConf;
        }
        this.logLevel = conf?.logLevel;
        this.logger.debug(`LogLevel ${this.logLevel}`);
        this.extensions = conf?.extensions ?? defaultExtensions;
        this.replacePairs = conf?.replacePairs
            ? Object.freeze(Object.fromEntries(Object.entries(conf.replacePairs).map(([k, v]) => [normalizeTitle(k), v])))
            : Object.freeze({});
        this.seriesIds = Object.freeze(this.readSeriesIds(conf?.seriesIds));
        this.languageCode = conf?.languageCode ?? "Hebrew";
        this.syncConfig = {
            referenceLanguages: conf?.referenceLanguages ?? defaultConf.referenceLanguages,
            splitPenaltyMs: conf?.splitPenaltyMs ?? defaultConf.splitPenaltyMs,
            maxOffsetMs: conf?.maxOffsetMs ?? defaultConf.maxOffsetMs,
            minSegmentEntries: conf?.minSegmentEntries ?? defaultConf.minSegmentEntries,
            minConfidence: conf?.minConfidence ?? defaultConf.minConfidence
        };
        this.checkEmbeddedSubtitles = conf?.checkEmbeddedSubtitles ?? false;
        this.logger.debug(
            `Replace pairs (${Object.keys(this.replacePairs).length}): ${Object.keys(this.replacePairs)
                .map((pairKey) => pairKey + " => " + this.replacePairs[pairKey])
                .join("; ")}`
        );
        this.logger.debug(
            `Series IDs (${Object.keys(this.seriesIds).length}): ${Object.keys(this.seriesIds)
                .map((key) => key + " => " + this.seriesIds[key])
                .join("; ")}`
        );
    }

    /**
     * Keys are normalised like a parsed series name. A value that gives no ID is dropped with a
     * warning, so the lookup for that series falls back to the cache and the search.
     */
    private readSeriesIds(seriesIds: SeriesIdsInterface | undefined): Record<string, string> {
        const result: Record<string, string> = {};
        for (const [key, value] of Object.entries(seriesIds ?? {})) {
            const id = parseIdOverride(value);
            if (id) {
                result[normalizeTitle(key)] = id;
            }
            else {
                this.logger.warn(`Ignoring seriesIds entry "${key}": no Ktuvit ID in "${value}"`);
            }
        }
        return result;
    }

    public replaceTitleIfNeeded(text: string): string {
        const replacement = this.replacePairs[normalizeTitle(text)];
        if (replacement) {
            this.logger.info(`Replaced "${text}" with "${replacement}" for query`);
            return replacement;
        }
        return text;
    }

    public getSeriesId(series: string): string | undefined {
        return this.seriesIds[normalizeTitle(series)];
    }

    public getLogLevel(): string {
        return this.logLevel;
    }

    public getExtensions(): string[] {
        return this.extensions;
    }

    public getLanguageCode(): string {
        return this.languageCode;
    }

    public getSyncConfig(): SyncConfig {
        return this.syncConfig;
    }

    public getCheckEmbeddedSubtitles(): boolean {
        return this.checkEmbeddedSubtitles;
    }
}
