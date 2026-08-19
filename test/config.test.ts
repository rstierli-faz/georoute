import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defaultCacheDir, loadEnv, userEnvPath } from "../src/config.js";

describe("config env layers", () => {
  let projectDir: string;
  let userEnv: string;
  const prevCwd = process.cwd();
  const prevUserAgent = process.env.GEO_USER_AGENT;
  const prevUserEnvPath = process.env.XDG_CONFIG_HOME;
  const prevCacheHome = process.env.XDG_CACHE_HOME;

  beforeEach(async () => {
    projectDir = await mkdtemp(path.join(tmpdir(), "georoute-config-"));
    userEnv = path.join(projectDir, "user-config", "georoute", ".env");
    process.env.XDG_CONFIG_HOME = path.join(projectDir, "user-config");
    process.chdir(projectDir);
    delete process.env.GEO_USER_AGENT;
  });

  afterEach(async () => {
    process.chdir(prevCwd);
    if (prevUserAgent === undefined) delete process.env.GEO_USER_AGENT;
    else process.env.GEO_USER_AGENT = prevUserAgent;
    if (prevUserEnvPath === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = prevUserEnvPath;
    if (prevCacheHome === undefined) delete process.env.XDG_CACHE_HOME;
    else process.env.XDG_CACHE_HOME = prevCacheHome;
    await rm(projectDir, { recursive: true, force: true });
  });

  it("userEnvPath() follows XDG_CONFIG_HOME", () => {
    expect(userEnvPath()).toBe(userEnv);
  });

  it("defaultCacheDir() uses XDG_CACHE_HOME", () => {
    process.env.XDG_CACHE_HOME = path.join(projectDir, "xdg-cache");
    expect(defaultCacheDir()).toBe(path.join(projectDir, "xdg-cache", "georoute"));
  });

  it("project .env overrides user config", async () => {
    await mkdir(path.dirname(userEnv), { recursive: true });
    await writeFile(userEnv, "GEO_USER_AGENT=user/0.1 (user@example.com)\n", "utf8");
    await writeFile(path.join(projectDir, ".env"), "GEO_USER_AGENT=project/0.1 (p@example.com)\n", "utf8");
    loadEnv();
    expect(process.env.GEO_USER_AGENT).toBe("project/0.1 (p@example.com)");
  });

  it("shell GEO_USER_AGENT wins over files", async () => {
    process.env.GEO_USER_AGENT = "shell/0.1 (shell@example.com)";
    await mkdir(path.dirname(userEnv), { recursive: true });
    await writeFile(userEnv, "GEO_USER_AGENT=user/0.1 (user@example.com)\n", "utf8");
    loadEnv();
    expect(process.env.GEO_USER_AGENT).toBe("shell/0.1 (shell@example.com)");
  });
});
