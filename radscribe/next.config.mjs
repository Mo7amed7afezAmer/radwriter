/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Next 16 uses Turbopack by default; an empty config silences the
  // webpack/turbopack mismatch warning. VAD/onnxruntime-web are only ever
  // imported dynamically on the client, so no node polyfills are needed.
  turbopack: {},
};

export default nextConfig;
