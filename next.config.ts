import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  webpack: (config) => {
    // pdf.js and transformers.js optionally pull in Node-only packages; we
    // only run them in the browser, so stub those out of the bundle.
    config.resolve.alias = {
      ...config.resolve.alias,
      canvas: false,
      sharp: false,
      "onnxruntime-node": false,
    };
    return config;
  },
};

export default nextConfig;
