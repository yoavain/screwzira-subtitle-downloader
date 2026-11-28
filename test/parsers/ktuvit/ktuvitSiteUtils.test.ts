import { isDownloadErrorPage, parseDownloadIdentifier, parseId, parseIdOverride, parseSubtitles } from "~src/parsers/ktuvit/ktuvitSiteUtils";
import { readFile } from "node:fs/promises";
import * as path from "node:path";
import type { Subtitle } from "~src/parsers/commonParser";


describe("Test ktuvit site utils", () => {
    it("test parseId", async () => {
        const queryLocation: string = path.resolve(__dirname, "..", "..", "resources", "parsers", "ktuvit", "findMovieQuery.json");
        const query: string = await readFile(queryLocation, { encoding: "utf8" });

        const movieId: string = parseId(query, "Frozen", 2013);

        expect(movieId).toEqual("0679D248C930F4659069AC9F9FA2E8D7");
    });
    it("Test parseSubtitles", async () => {
        const pageLocation: string = path.resolve(__dirname, "..", "..", "resources", "parsers", "ktuvit", "moviePage.html");
        const page: string = await readFile(pageLocation, { encoding: "utf8" });

        const parsedMovieSubtitles: Subtitle[] = parseSubtitles(page);

        expect(parsedMovieSubtitles).toEqual([
            { id: "E00664CE8F1C1D95D55CC21E85C1A031", name: "Frozen.2013.1080p.BluRay.x264-SPARKS" },
            { id: "8B8AF1119319F258900BD7FF7A92EE5A", name: "Frozen.2013.2160p.UHD.Bluray.x265-Aviator.srt" },
            { id: "4BC6EC91ADEAA0A46AA5E0954BED3347", name: "Frozen.2013.1080p.BluRay.H264.AAC-RARBG" },
            { id: "317670E777F61C4AD2B71E9714A2C5AB", name: "Frozen.2013.720p.BluRay.x264-SPARKS" },
            { id: "316C38680D0F36489DA0C742E8F18F4A", name: "Frozen.2013.720p.BluRay.x264.YIFY" },
            { id: "A31031B5FB5E289E00B59503C61492D9", name: "Frozen.2013.720p.BluRay.H264.AAC-RARBG" },
            { id: "B38789342D9D6377AD83F027F30233DD", name: "Frozen.2013.1080p.Bluray.HEVC.x265.AAC.5.1-GIRAYS" },
            { id: "21263F4C6A84339B6B74148D35AC57F0", name: "Frozen.2013.1080p.BluRay.H264.AAC-RARBG" },
            { id: "A74371FF3C880EC1A1E2824C70B29FF2", name: "Frozen.2013.720p.BluRay.x264.YIFY" },
            { id: "950B139B3B6BD5C20CE0B90F0A73555F", name: "Frozen.2013.720p.BluRay.H264.AAC-RARBG" },
            { id: "8C320E2C5A5E26CB47F050195912E6FB", name: "Frozen.2013.720p.BluRay.x264-SPARKS" },
            { id: "F7B22B89894B2AB7E0D3BADA8263FAEE", name: "Frozen.2013.1080p.BRRip.x264-YIFY" },
            { id: "8AAF8BD11EF634A60A574603CD8083B1", name: "Frozen.2013.1080p.BluRay.x264-SPARKS" }
        ]);
    });
    it("parseId returns undefined when queryBody is empty", () => {
        expect(parseId("", "Frozen", 2013)).toBeUndefined();
    });

    it("parseDownloadIdentifier returns falsy when queryBody is empty", () => {
        expect(parseDownloadIdentifier("")).toBeFalsy();
    });

    it("test parseDownloadIdentifier", () => {
        const output = "{\"ValidIn\":0,\"DownloadIdentifier\":\"b53e6717-98ed-4827-9fae-083b5004b22a\",\"IsSuccess\":true,\"ErrorMessage\":\"\"}";
        const downloadIdentifier = parseDownloadIdentifier(output);

        expect(downloadIdentifier).toEqual("b53e6717-98ed-4827-9fae-083b5004b22a");
    });

    describe("isDownloadErrorPage", () => {
        it("detects the error page Ktuvit returns instead of a subtitle", async () => {
            const errorPageLocation: string = path.resolve(__dirname, "..", "..", "resources", "parsers", "ktuvit", "downloadRequestNotFound.txt");
            expect(isDownloadErrorPage(await readFile(errorPageLocation))).toBe(true);
        });

        it("treats an empty body as an error page", () => {
            expect(isDownloadErrorPage(Buffer.alloc(0))).toBe(true);
        });

        it("accepts a subtitle file", () => {
            expect(isDownloadErrorPage(Buffer.from("1\r\n00:00:30,000 --> 00:00:33,789\r\nשלום\r\n"))).toBe(false);
        });

        it("accepts a full-size subtitle that quotes the error message in its text", () => {
            const subtitle = `1\r\n00:00:01,000 --> 00:00:02,000\r\nהבקשה לא נמצאה\r\n\r\n${"2\r\n00:00:03,000 --> 00:00:04,000\r\nטקסט\r\n\r\n".repeat(50)}`;
            expect(isDownloadErrorPage(Buffer.from(subtitle))).toBe(false);
        });
    });
});

describe("parseIdOverride", () => {
    const ID = "D5CCEAE45E62D3A64328F63E0B2821C1";

    it.each([
        ["a bare ID", ID],
        ["a bare ID with spaces around it", `  ${ID}  `],
        ["the series page URL", `https://www.ktuvit.me/MovieInfo.aspx?ID=${ID}`],
        ["a URL with a lowercase parameter name", `https://www.ktuvit.me/MovieInfo.aspx?id=${ID}`],
        ["a URL with other parameters", `https://www.ktuvit.me/MovieInfo.aspx?tab=1&ID=${ID}`]
    ])("takes the ID from %s", (_label, value) => {
        expect(parseIdOverride(value)).toBe(ID);
    });

    it.each([
        ["a URL with no ID parameter", "https://www.ktuvit.me/MovieInfo.aspx"],
        ["a URL with an empty ID", "https://www.ktuvit.me/MovieInfo.aspx?ID="],
        ["text that is neither an ID nor a URL", "scrubs 2026"],
        ["a word that is not an ID", "Scrubs"],
        ["a URL whose ID has the wrong shape", "https://www.ktuvit.me/MovieInfo.aspx?ID=Scrubs"],
        ["an empty string", ""],
        ["a non-string value", 42]
    ])("returns undefined for %s", (_label, value) => {
        expect(parseIdOverride(value)).toBeUndefined();
    });
});
