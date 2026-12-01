// Keeps the Ktuvit login out of plain-text searches of the bundle. The key ships next to the
// masked values, so this is a speed bump against secret scrapers, not protection.
// webpack.config.ts imports this file, so it must not use path aliases.

const xor = (data: Buffer, keyBase64: string): Buffer => {
    const key: Buffer = Buffer.from(keyBase64, "base64");
    return Buffer.from(data.map((byte, i) => byte ^ key[i % key.length]));
};

export const mask = (value: string, keyBase64: string): string => xor(Buffer.from(value, "utf8"), keyBase64).toString("base64");

export const unmask = (masked: string, keyBase64: string): string => xor(Buffer.from(masked, "base64"), keyBase64).toString("utf8");
