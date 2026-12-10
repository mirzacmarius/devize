import { httpRouter } from "convex/server";
import { auth } from "./auth";
import { CALLBACK_PATH, SIMULATOR_PATH } from "./efactura/config";
import { callback } from "./efactura/connection";
import { simulatorGet, simulatorPost } from "./efactura/simulator";

const http = httpRouter();

auth.addHttpRoutes(http);

// Where ANAF sends someone back after they authorized Devize
// (efactura/connection.ts).
http.route({ path: CALLBACK_PATH, method: "GET", handler: callback });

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
