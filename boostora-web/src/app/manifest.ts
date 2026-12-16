import type { MetadataRoute } from "next";

/**
 * Web app manifest (served at /manifest.webmanifest). Lets a phone or desktop browser install Boostora as an app that opens in its own window.
 * Colours match the existing theme-color and brand identity. start_url is the public home page, which always exists and
 * does not depend on a stored sign-in; signed-in users reach their area the same way they do in the browser.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Boostora",
    short_name: "Boostora",
    description: "Earn from simple social tasks, or grow your reach with real engagement.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#064D2B",
    theme_color: "#064D2B",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
