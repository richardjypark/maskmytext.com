const CopyWebpackPlugin = require("copy-webpack-plugin");
const { createHash } = require("crypto");
const path = require("path");
const { Compilation, sources } = require("webpack");

// Get version from environment or generate timestamp-based version
const SW_VERSION = process.env.GITHUB_SHA
  ? `mask-my-text-${process.env.GITHUB_SHA.substring(0, 8)}`
  : `mask-my-text-${new Date()
      .toISOString()
      .replace(/[^0-9]/g, "")
      .slice(0, 14)}`;

/**
 * Puts every file of the build in place of BUILD_FILES in the service worker, as [path, SHA-256], so
 * that what it saves for offline use can't differ from what the page loads.
 */
const listFilesInServiceWorker = {
  apply: (compiler) =>
    compiler.hooks.compilation.tap("ListFiles", (compilation) =>
      compilation.hooks.processAssets.tap(
        { name: "ListFiles", stage: Compilation.PROCESS_ASSETS_STAGE_REPORT },
        (assets) => {
          const files = Object.keys(assets)
            .filter((name) => name !== "service-worker.js")
            .sort() // The same build must give the same worker, or browsers take it for a new version.
            .map((name) => {
              if (name.endsWith(".html")) return [name, ""];
              const hash = createHash("sha256").update(assets[name].buffer());
              return [name, `sha256-${hash.digest("base64")}`];
            });
          compilation.updateAsset("service-worker.js", (worker) => {
            const [before, after, ...more] = worker.source().split("BUILD_FILES");
            if (after === undefined || more.length > 0) {
              throw new Error("service-worker.js must use BUILD_FILES once.");
            }
            return new sources.RawSource(before + JSON.stringify(files) + after);
          });
        }
      )
    ),
};

module.exports = {
  entry: {
    bootstrap: "./bootstrap.js",
    "service-worker": "./service-worker.js",
  },
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "[name].js",
    chunkFilename: "[name].js",
    publicPath: "./",
    clean: true,
  },
  mode: process.env.NODE_ENV === "production" ? "production" : "development",
  devtool: false,
  plugins: [
    new CopyWebpackPlugin({
      patterns: [
        { from: "index.html" },
        { from: "manifest.json" },
        { from: "styles", to: "styles" },
        { from: "icons", to: "icons" },
      ],
    }),
    listFilesInServiceWorker,
  ],
  module: {
    rules: [
      {
        // The hash keeps scripts from ever loading the text core of another deployment.
        test: /\.wasm$/,
        type: "asset/resource",
        generator: { filename: "[name].[contenthash][ext]" },
      },
      {
        test: /service-worker\.js$/,
        use: [
          {
            loader: "string-replace-loader",
            options: {
              search: 'const CACHE_NAME = ".*?"',
              replace: `const CACHE_NAME = "${SW_VERSION}"`,
              flags: "g",
            },
          },
        ],
      },
    ],
  },
  resolve: {
    extensions: [".js", ".wasm"],
  },
  devServer: {
    static: {
      directory: path.join(__dirname, "dist"),
    },
    compress: true,
    port: 8080,
    historyApiFallback: true,
    hot: false,
    liveReload: false,
    client: false,
    webSocketServer: false,
  },
};
