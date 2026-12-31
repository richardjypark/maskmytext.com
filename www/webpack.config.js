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
 * Fills in what only the build knows. In the page, that is BUILD_VERSION, and the names of the text core
 * for TEXT_CORE and of the stylesheet for STYLESHEET. In the service worker, BUILD_FILES becomes a list of
 * all files as [path, SHA-256], so that what it saves for offline use can't differ from what the page loads.
 */
const fillInFiles = {
  apply: (compiler) =>
    compiler.hooks.compilation.tap("FillInFiles", (compilation) =>
      compilation.hooks.processAssets.tap(
        { name: "FillInFiles", stage: Compilation.PROCESS_ASSETS_STAGE_REPORT },
        (assets) => {
          const fillIn = (name, placeholder, value) =>
            compilation.updateAsset(name, (asset) => {
              const [before, after, ...more] = String(asset.source()).split(placeholder);
              if (after === undefined || more.length > 0) {
                throw new Error(`${name} must use ${placeholder} once.`);
              }
              return new sources.RawSource(before + value + after);
            });

          fillIn("index.html", "BUILD_VERSION", SW_VERSION);
          fillIn("index.html", "TEXT_CORE", Object.keys(assets).find((name) => name.endsWith(".wasm")));
          fillIn("index.html", "STYLESHEET", Object.keys(assets).find((name) => name.endsWith(".css")));
          const files = Object.keys(assets)
            .filter((name) => name !== "service-worker.js")
            .sort() // The same build must give the same worker, or browsers take it for a new version.
            .map((name) => {
              if (name.endsWith(".html")) return [name, ""];
              const hash = createHash("sha256").update(assets[name].buffer());
              return [name, `sha256-${hash.digest("base64")}`];
            });
          fillIn("service-worker.js", "BUILD_FILES", JSON.stringify(files));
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
        // The hash keeps the service worker of an older version from answering with the stylesheet that it saved.
        { from: "styles", to: "styles/[name].[contenthash][ext]" },
        { from: "icons", to: "icons" },
      ],
    }),
    fillInFiles,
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
