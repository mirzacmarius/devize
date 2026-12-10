import { httpRouter } from "convex/server";
import { auth } from "./auth";
import { SIMULATOR_PATH } from "./efactura/config";
import { simulatorGet, simulatorPost } from "./efactura/simulator";

const http = httpRouter();

auth.addHttpRoutes(http);

// The ANAF simulator, answering only where ANAF_SIMULATOR=on
// (efactura/simulator.ts).
http.route({
  pathPrefix: `${SIMULATOR_PATH}/`,
  method: "GET",
  handler: simulatorGet,
});
http.route({
  pathPrefix: `${SIMULATOR_PATH}/`,
  method: "POST",
  handler: simulatorPost,
});

export default http;
