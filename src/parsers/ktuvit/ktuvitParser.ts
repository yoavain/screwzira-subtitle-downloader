import { toTitleCase } from "~src/stringUtils";
import type { Subtitle } from "~src/parsers/commonParser";
import { CommonParser } from "~src/parsers/commonParser";
import { isDownloadErrorPage, parseDownloadIdentifier, parseId, parseSubtitles } from "~src/parsers/ktuvit/ktuvitSiteUtils";
import * as path from "node:path";
import type { ParserInterface } from "~src/parsers/parserInterface";
import type { LoggerInterface } from "~src/logger";
import type { NotifierInterface } from "~src/notifier";
import { NotificationType } from "~src/notifier";
import type { ClassifierInterface, MovieFileClassificationInterface, TvEpisodeFileClassificationInterface } from "~src/classifier";
import { FileClassification } from "~src/classifier";
import type { FetchOptions } from "~src/types";
import { writeFile } from "~src/fileUtils";
import type { TvShowIdCache } from "~src/parsers/ktuvit/tvShowIdCache";
import { decodeSubtitle, encodeSubtitle } from "~src/sync/subtitleEncoding";


export type GetMovieResponse = {
    EngName: string,
    ID: string,
    HebName: string,
    ReleaseDate: number,
    IsSeries: boolean,
    ImdbID: string,
    IMDB_Link?: string,
    FilmRunTimeMinutes?: number,
    Summary?: string,
    FolderID?: string,
    CreateDate?: string,
    Rating?: number,
    NumberOfVoters?: number,
    NumOfSubs?: number,
    FilmImage?: unknown,
    UrlParam?: unknown,
    Actors?: string,
    Countries?: unknown[],
    Directors?: string,
    Genres?: string,
    Languages?: unknown[],
    Studios?: unknown[]
}

type DownloadBestSubtitlesResponse = {
    success: boolean,
    errorMessage?: string
}

enum DownloadFileStatus {
    SUCCESS,
    FAILED,
    ERROR_PAGE
}

export class KtuvitParser extends CommonParser implements ParserInterface {
    private readonly baseUrl: string = "https://www.ktuvit.me";
    // Ktuvit intermittently serves an error page instead of the subtitle, sometimes for over 15 seconds in a row.
    // A download identifier is single-use and expires within about a second, so each retry requests a fresh
    // identifier and downloads it at once. The delays only wait out a bad stretch; they never go between the two calls.
    private readonly downloadRetryDelaysMs: number[] = [250, 500, 1000, 2000, 4000, 8000];
    private readonly email: string;
    private readonly password: string;
    private readonly tShowIdCache: TvShowIdCache;

    private cookie: string[];

    constructor(email: string, password: string, logger: LoggerInterface, notifier: NotifierInterface, classifier: ClassifierInterface, tvShowIdCache: TvShowIdCache) {
        super(logger, notifier, classifier);
        this.email = email;
        this.password = password;
        this.tShowIdCache = tvShowIdCache;
    }

    async handleMovie(movie: MovieFileClassificationInterface): Promise<void> {
        const { filenameNoExtension, relativePath, movieName, movieYear } = movie;
        const contextMessage = `movie "${toTitleCase(movieName)}" (${movieYear})`;
        this.logger.info(`Handling ${contextMessage}`);

        if (!this.cookie) {
            await this.login(this.email, this.password);
        }
        if (!this.cookie) {
            this.notifier.notif(`Failed to login to ${this.baseUrl}`, NotificationType.FAILED, true);
            return;
        }

        let movieId: string = await this.findId(movie, contextMessage, movieName, movieYear);
        if (!movieId) {
            const alternativeName: string = this.classifier.findAlternativeName(movieName);
            if (alternativeName && movieName !== alternativeName) {
                const alternativeContextMessage = `movie "${toTitleCase(alternativeName)}" (${movieYear})`; 
                movieId = await this.findId(movie, alternativeContextMessage, alternativeName, movieYear);
            }
        }
        if (!movieId) {
            this.notifier.notif(`Unable to find movie ID for ${contextMessage}`, NotificationType.FAILED, true);
            return;
        }

        const options: FetchOptions = this.getMovieSubtitlesOptions(movieId);
        const subtitles: Subtitle[] = await this.getSubtitles(options, contextMessage);
        if (!subtitles?.length) {
            this.notifier.notif(`Unable to find subtitles for ${contextMessage}`, NotificationType.FAILED, true);
            return;
        }

        const excludeList: string[] = this.getMovieExcludeList(movieName, movieYear);
        const downloadResponse: DownloadBestSubtitlesResponse = await this.downloadBestSubtitles(movieId, subtitles, excludeList, filenameNoExtension, relativePath, contextMessage);
        if (downloadResponse.success) {
            this.notifier.notif(`Successfully downloaded Subtitles for ${contextMessage}`, NotificationType.DOWNLOAD);
        }
        else {
            this.notifier.notif(downloadResponse.errorMessage, NotificationType.FAILED);
        }
    }

    async handleEpisode(tvEpisode: TvEpisodeFileClassificationInterface): Promise<void> {
        const { filenameNoExtension, relativePath, series, season, episode, seriesId: configSeriesId } = tvEpisode;
        const contextMessage = `series "${toTitleCase(series)}" season ${season} episode ${episode}`;
        this.logger.info(`Handling ${contextMessage}`);

        if (!this.cookie) {
            await this.login(this.email, this.password);
        }
        if (!this.cookie) {
            this.notifier.notif(`Failed to login to ${this.baseUrl}`, NotificationType.FAILED, true);
            return;
        }

        // A configured ID wins over the cache and the search: two series can share one English name
        if (configSeriesId) {
            this.logger.info(`Using configured series ID ${configSeriesId} for ${contextMessage}`);
        }
        const seriesId: string = configSeriesId ?? await this.tShowIdCache.getTvShowId(series, () => this.findId(tvEpisode, contextMessage, series));
        if (!seriesId) {
            this.notifier.notif(`Unable to find series ID for ${contextMessage}`, NotificationType.FAILED, true);
            return;
        }

        const options: FetchOptions = this.getEpisodeSubtitlesOptions(seriesId, season, episode);
        const subtitles: Subtitle[] = await this.getSubtitles(options, contextMessage);
        if (!subtitles?.length) {
            this.notifier.notif(`Unable to find subtitles for ${contextMessage}`, NotificationType.FAILED, true);
            return;
        }

        const excludeList: string[] = this.getTvSeriesExcludeList(series);
        const downloadResponse: DownloadBestSubtitlesResponse = await this.downloadBestSubtitles(seriesId, subtitles, excludeList, filenameNoExtension, relativePath, contextMessage);
        if (downloadResponse.success) {
            this.notifier.notif(`Successfully downloaded Subtitles for ${contextMessage}`, NotificationType.DOWNLOAD);
        }
        else {
            this.notifier.notif(downloadResponse.errorMessage, NotificationType.FAILED);
        }
    }

    private async login(email: string, password: string): Promise<void> {
        const options: FetchOptions = {
            url: `${this.baseUrl}/Services/MembershipService.svc/Login`,
            requestInit: {
                method: "POST",
                headers: {
                    "User-Agent": this.userAgent,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    request: {
                        Email: email,
                        Password: password
                    }
                })
            }
        };

        let response: Response;
        try {
            this.logger.debug("Login into Ktuvit.me");
            response = await this.fetchWithRetry(options.url, options.requestInit);
            if (response.status === 200) {
                this.cookie = response.headers.getSetCookie();
            }
            else {
                await this.handleError(response.statusText, response);
            }
        }
        catch (error) {
            await this.handleError(error?.message ?? error, response);
        }
    }

    private buildSearchOptions(name: string, type: FileClassification, movieYear?: number): FetchOptions {
        return {
            url: `${this.baseUrl}/Services/ContentProvider.svc/SearchPage_search`,
            requestInit: {
                method: "POST",
                headers: {
                    "User-Agent": this.userAgent,
                    "Content-Type": "application/json",
                    "Cookie": this.cookie.join("; ")
                },
                body: JSON.stringify({
                    request: {
                        FilmName: name,
                        Actors: [],
                        Studios: null,
                        Directors: [],
                        Genres: [],
                        Countries: [],
                        Languages: [],
                        Rating: [],
                        Page: 1,
                        WithSubsOnly: false,
                        SearchType: type === FileClassification.MOVIE ? "0" : "1",
                        Year: type === FileClassification.MOVIE ? movieYear : ""
                    }
                })
            }
        };
    }

    private async findId(classification: MovieFileClassificationInterface | TvEpisodeFileClassificationInterface, contextMessage: string, name: string, year?: number): Promise<string> {
        const { type } = classification;
        const options: FetchOptions = this.buildSearchOptions(name, type, year);

        let response: Response;
        try {
            this.logger.debug(`Searching for ${contextMessage}`);
            response = await this.fetchWithRetry(options.url, options.requestInit);
            if (response.status === 200) {
                const body = await response.json() as { d: string };
                return parseId(body.d, name, year);
            }
            else {
                await this.handleError(response.statusText, response);
            }
        }
        catch (error) {
            await this.handleError(error?.message ?? error, response);
        }
    }

    private getMovieSubtitlesOptions(movieId: string): FetchOptions {
        return {
            url: `${this.baseUrl}/MovieInfo.aspx?ID=${movieId}`,
            requestInit: {
                headers: {
                    "User-Agent": this.userAgent,
                    "Cookie": this.cookie.join("; ")
                }
            }
        };
    }

    private getEpisodeSubtitlesOptions(seriesId: string, season: number, episode: number): FetchOptions {
        return {
            url: `${this.baseUrl}/Services/GetModuleAjax.ashx?moduleName=SubtitlesList&SeriesID=${seriesId}&Season=${season}&Episode=${episode}`,
            requestInit: {
                headers: {
                    "User-Agent": this.userAgent,
                    "Referer": `${this.baseUrl}/MovieInfo.aspx?ID=${seriesId}`,
                    "Cookie": this.cookie.join("; ")
                }
            }
        };
    }

    private async getSubtitles(options: FetchOptions, contextMessage: string): Promise<Subtitle[]> {
        let response: Response;
        try {
            this.logger.debug(`Searching subtitles for ${contextMessage}`);
            response = await this.fetchWithRetry(options.url, options.requestInit);
            if (response.status === 200) {
                return parseSubtitles(await response.text());
            }
            else {
                await this.handleError(response.statusText, response);
            }
        }
        catch (error) {
            await this.handleError(error?.message ?? error, response);
        }
    }

    private async getDownloadIdentifier(id: string, subtitleId: string, contextMessage: string): Promise<string> {
        this.logger.info(`Downloading: ${subtitleId}`);
        const options: FetchOptions = {
            url: `${this.baseUrl}/Services/ContentProvider.svc/RequestSubtitleDownload`,
            requestInit: {
                method: "POST",
                headers: {
                    "User-Agent": this.userAgent,
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                    "Referer": `${this.baseUrl}/MovieInfo.aspx?ID=${id}`,
                    "Cookie": this.cookie.join("; ")
                },
                body: JSON.stringify({
                    request: {
                        FilmID: id,
                        SubtitleID: subtitleId,
                        FontSize: 0,
                        FontColor: "",
                        PredefinedLayout: -1
                    }
                })
            }
        };

        let response: Response;
        try {
            this.logger.debug(`Looking for download identifier for ${contextMessage}`);
            response = await this.fetchWithRetry(options.url, options.requestInit);
            if (response.status === 200) {
                const body = await response.json() as { d: string };
                return parseDownloadIdentifier(body.d);
            }
            else {
                this.logger.error(response.statusText);
            }
        }
        catch (error) {
            this.logger.error(error instanceof Error ? error.message : String(error));
        }
    }

    private async downloadFile(movieId: string, downloadIdentifier: string, filenameNoExtension: string, relativePath: string, contextMessage: string): Promise<DownloadFileStatus> {
        this.logger.info(`Downloading: ${downloadIdentifier}`);
        const options: FetchOptions = {
            url: `${this.baseUrl}/Services/DownloadFile.ashx?DownloadIdentifier=${downloadIdentifier}`,
            requestInit: {
                headers: {
                    "User-Agent": this.userAgent,
                    "Accept": "*/*",
                    "Referer": `${this.baseUrl}/MovieInfo.aspx?ID=${movieId}`,
                    "Cookie": this.cookie.join("; ")
                }
            }
        };

        let response: Response;
        try {
            this.logger.debug(`Downloading subtitle for ${contextMessage}`);
            response = await this.fetchWithRetry(options.url, options.requestInit);
            if (response.status === 200) {
                const body: Buffer = Buffer.from(await response.arrayBuffer());
                if (isDownloadErrorPage(body)) {
                    this.logger.warn(`Ktuvit returned an error page instead of a subtitle: "${body.toString("utf-8")}"`);
                    return DownloadFileStatus.ERROR_PAGE;
                }

                const destination: string = path.resolve(relativePath, `${filenameNoExtension}.${this.classifier.getSubtitlesSuffix()}`);
                this.logger.verbose(`writing response to ${destination}`);

                // Ktuvit serves each subtitle in the encoding it was uploaded in, often Windows-1255
                await writeFile(destination, encodeSubtitle(decodeSubtitle(body)));
                return DownloadFileStatus.SUCCESS;
            }
            else {
                this.logger.error(response.statusText);
            }
        }
        catch (error) {
            this.logger.error(error instanceof Error ? error.message : String(error));
        }
        return DownloadFileStatus.FAILED;
    }

    private async downloadBestSubtitles(
        id: string, subtitles: Subtitle[], excludeList: string[],
        filenameNoExtension: string, relativePath: string, contextMessage: string
    ): Promise<DownloadBestSubtitlesResponse> {
        const subtitleId: string = this.findClosestMatch(filenameNoExtension, subtitles, excludeList);
        for (let attempt = 0; ; attempt++) {
            const downloadIdentifier: string = await this.getDownloadIdentifier(id, subtitleId, contextMessage);
            if (!downloadIdentifier) {
                return {
                    success: false,
                    errorMessage: `Unable to find subtitle download identifier for ${contextMessage}`
                };
            }

            const status: DownloadFileStatus = await this.downloadFile(id, downloadIdentifier, filenameNoExtension, relativePath, contextMessage);
            if (status === DownloadFileStatus.ERROR_PAGE && attempt < this.downloadRetryDelaysMs.length) {
                const delayMs: number = this.downloadRetryDelaysMs[attempt];
                this.logger.info(`Retrying download for ${contextMessage} in ${delayMs}ms (attempt ${attempt + 2} of ${this.downloadRetryDelaysMs.length + 1})`);
                await new Promise((resolve) => setTimeout(resolve, delayMs));
                continue;
            }

            const success: boolean = status === DownloadFileStatus.SUCCESS;
            return {
                success,
                errorMessage: !success && `Failed downloading subtitle for ${contextMessage}`
            };
        }
    }
}
