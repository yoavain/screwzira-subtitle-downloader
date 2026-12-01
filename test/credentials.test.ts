import { randomBytes } from "node:crypto";
import { mask, unmask } from "~src/credentials";

describe("credentials masking", () => {
    const key: string = randomBytes(32).toString("base64");

    it.each([
        "dummy@example.com",
        "a dummy password that is longer than the thirty-two byte key",
        "סיסמה-לדוגמה"
    ])("restores %s", (value: string) => {
        const masked: string = mask(value, key);

        expect(masked).not.toContain(value);
        expect(Buffer.from(masked, "base64").toString("utf8")).not.toEqual(value);
        expect(unmask(masked, key)).toEqual(value);
    });
});
