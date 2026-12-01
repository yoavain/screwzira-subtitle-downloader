 
require("dotenv").config({ quiet: true });

import webpack from "webpack";
import CopyWebpackPlugin from "copy-webpack-plugin";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { mask } from "./src/credentials";

if (!process.env.KTUVIT_EMAIL || !process.env.KTUVIT_PASSWORD) {
    throw new Error("Missing Ktuvit credentials");
}

// A new key for every build
const credentialsKey: string = randomBytes(32).toString("base64");

export const baseConfig: webpack.Configuration = {
    mode: "production",
    entry: "./src/index.ts",
    target: "node",
    node: {
        __filename: true,
        __dirname: true
    },
    output: {
        path: path.join(__dirname, "_build"),
        filename: "index.js"
    },
    module: {
        rules: [
            {
                test: /\.ts$/,
                exclude: /node_modules/,
                use: {
                    loader: "ts-loader",
                    options: {
                        configFile: "tsconfig.build.json",
                        transpileOnly: true
                    }
                }
            }
        ]
    },
    resolve: {
        extensions: [".ts", ".js"],
        alias: {
            "~src": path.resolve(__dirname, "src"),
            "~test": path.resolve(__dirname, "test"),
            "~resources": path.resolve(__dirname, "resources")
        }
    },
    plugins: [
        new webpack.DefinePlugin({
            KTUVIT_KEY: JSON.stringify(credentialsKey),
            KTUVIT_EMAIL: JSON.stringify(mask(process.env.KTUVIT_EMAIL, credentialsKey)),
            KTUVIT_PASSWORD: JSON.stringify(mask(process.env.KTUVIT_PASSWORD, credentialsKey))
        }),
        new webpack.IgnorePlugin({ resourceRegExp: /\.(css|less)$/ }),
        new CopyWebpackPlugin({
            patterns: [
                // node-notifier 12.1.0 ships an unsigned snoretoast-x64.exe (SnoreToast 0.9.1, KDE build). Accepted risk,
                // as are the Snyk "Review recommended" ratings of growly and is-inside-container (inactivity only)
                {
                    from: "node_modules/node-notifier/vendor/snoreToast/snoretoast-x64.exe",
                    to: "../dist/snoretoast-x64.exe",
                    toType: "file"
                },
                {
                    from: "resources/bin/ktuvit-downloader-launcher.exe",
                    to: "../dist/ktuvit-downloader-launcher.exe",
                    toType: "file"
                },
                {
                    from: "resources/notif-icons-ktuvit/",
                    to: "../dist/notif-icons/"
                },
                {
                    from: "resources/mkvtoolnix/",
                    to: "../dist/mkvtoolnix/"
                }
            ]
        })
    ],
    stats: {
        errorDetails: true
    },
    devtool: "source-map"
};

export default baseConfig;
