import type { NextConfig } from "next";

const portalBase = process.env.PORTAL_BASE_PATH ?? "";
if (portalBase && !/^(\/[a-zA-Z0-9_-]+)+$/.test(portalBase)) {
    throw new Error("PORTAL_BASE_PATH must be empty or a path without a trailing slash.");
}
const basePath = `${portalBase}/codesprint`;

const nextConfig: NextConfig = {
    output: "export",
    basePath,
    trailingSlash: true,
    env: {
        NEXT_PUBLIC_CODESPRINT_BASE: basePath,
        NEXT_PUBLIC_CODESPRINT_RETURN: `${portalBase}/`,
    },
};

export default nextConfig;
