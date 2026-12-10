import { generateKeyPairSync } from "node:crypto";
import { mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { bunx, run, start, waitFor } from "./processes";

const repo = path.resolve(import.meta.dirname, "../../../..");
const functions = path.join(repo, "packages/backend/convex");

export type Backend = {
  /** The address the app and the tests talk to, like http://127.0.0.1:3210. */
  url: string;
  /** Where its HTTP actions answer. */
  siteUrl: string;
  /** Lets the tests call internal functions, such as Convex Auth's store. */
  adminKey: string;
};

/**
 * A local Convex backend of the tests' own, with an empty database and the
 * functions of packages/backend/convex. It runs from a project folder of its
 * own (e2e/.output/backend, which links to those functions), so it never
 * reads or rewrites packages/backend/.env.local or the backend a laptop's
 * `convex dev` keeps there. The first run downloads the backend binary.
 */
export async function startConvex(options: {
  output: string;
  cloudPort: number;
  sitePort: number;
  appUrl: string;
}): Promise<Backend> {
  const { output, cloudPort, sitePort, appUrl } = options;
  const project = path.join(output, "backend");
  await rm(project, { recursive: true, force: true });
  await mkdir(project, { recursive: true });
  await symlink(
    path.relative(project, functions),
    path.join(project, "convex"),
  );
  // The CLI wants the convex package among the project's dependencies; it
  // finds the one installed at the repository's root.
  const backend = JSON.parse(
    await readFile(path.join(functions, "../package.json"), "utf8"),
  ) as { dependencies: Record<string, string> };
  await writeFile(
    path.join(project, "package.json"),
    `${JSON.stringify(
      {
        name: "devize-e2e-backend",
        private: true,
        type: "module",
        dependencies: { convex: backend.dependencies.convex },
      },
      null,
      2,
    )}\n`,
  );

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    // No Convex account: a local backend, as an agent runs one.
    CONVEX_AGENT_MODE: "anonymous",
    // Set and empty, so no .env file can name another deployment.
    CONVEX_DEPLOYMENT: "",
  };
  for (const name of [
    "CONVEX_DEPLOY_KEY",
    "CONVEX_SELF_HOSTED_URL",
    "CONVEX_SELF_HOSTED_ADMIN_KEY",
    "CONVEX_URL",
  ]) {
    delete env[name];
  }

  let ready = false;
  const convex = start(
    "convex",
    [
      ...bunx,
      "convex",
      "dev",
      "--typecheck",
      "disable",
      // The functions folder is packages/backend's: its _generated stays as
      // committed.
      "--codegen",
      "disable",
      "--tail-logs",
      process.env.E2E_VERBOSE === "1" ? "always" : "disable",
      "--local-cloud-port",
      String(cloudPort),
      "--local-site-port",
      String(sitePort),
    ],
    {
      cwd: project,
      env,
      onLine: (line) => {
        if (line.includes("Convex functions ready")) ready = true;
      },
    },
  );
  await waitFor("The local Convex backend", convex, async () => ready, 180_000);

  // Sign-in tokens need a key pair. Codes go out without a bot check, and
  // links in emails point at the app under test.
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const jwks = JSON.stringify({
    keys: [{ use: "sig", ...publicKey.export({ format: "jwk" }) }],
  });
  const variables = path.join(project, "variables.env");
  await writeFile(
    variables,
    [
      `JWT_PRIVATE_KEY=${pem.trimEnd().replace(/\n/g, " ")}`,
      `JWKS=${jwks}`,
      `SITE_URL=${appUrl}`,
      "TURNSTILE_CHECK=off",
      "",
    ].join("\n"),
  );
  // The deployment `convex dev` wrote to the project's .env.local.
  const { CONVEX_DEPLOYMENT: _, ...settings } = env;
  await run([...bunx, "convex", "env", "set", "--from-file", variables], {
    cwd: project,
    env: settings,
  });

  const config = JSON.parse(
    await readFile(
      path.join(project, ".convex/local/default/config.json"),
      "utf8",
    ),
  ) as { adminKey: string };
  return {
    url: `http://127.0.0.1:${cloudPort}`,
    siteUrl: `http://127.0.0.1:${sitePort}`,
    adminKey: config.adminKey,
  };
}
