/**
 * The build asks for the not-found page with this header, at an address no
 * route has, and writes the answer to 404.html (vite.config.ts). src/server.ts
 * answers that request with 200, the only status the build keeps.
 */
export const notFoundPageHeader = "x-devize-not-found-page";
