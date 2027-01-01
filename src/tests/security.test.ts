import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FastifyInstance } from "fastify";
import { buildApp } from "../app";
import { prisma } from "../utils/prisma";
import { TEST_JWT_SECRET } from "./test-env";
import { createUser, resetDatabase } from "./helpers";

const ALLOWED_ORIGIN = "http://localhost:5173";
const FOREIGN_ORIGIN = "https://site-malicioso.example";

describe("segurança", () => {
	let app: FastifyInstance;

	beforeAll(async () => {
		app = await buildApp({ rateLimit: false });
	});

	afterAll(async () => {
		await app.close();
	});

	beforeEach(async () => {
		await resetDatabase();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	describe("erros internos", () => {
		it("responde 500 com mensagem genérica, sem detalhes do erro", async () => {
			vi.spyOn(prisma.product, "findMany").mockRejectedValueOnce(
				new Error("FATAL: tenant/user postgres.segredo not found em db.interno:5432")
			);

			const response = await app.inject({ method: "GET", url: "/products" });

			expect(response.statusCode).toBe(500);
			expect(response.json()).toEqual({ message: "Erro interno do servidor" });
			expect(response.body).not.toContain("postgres");
			expect(response.body).not.toContain("debug");
		});
	});

	describe("CORS e origem", () => {
		it("autoriza a origem configurada, com credenciais", async () => {
			const response = await app.inject({ method: "GET", url: "/products", headers: { origin: ALLOWED_ORIGIN } });

			expect(response.headers["access-control-allow-origin"]).toBe(ALLOWED_ORIGIN);
			expect(response.headers["access-control-allow-credentials"]).toBe("true");
		});

		it("não autoriza origem desconhecida", async () => {
			const simple = await app.inject({ method: "GET", url: "/products", headers: { origin: FOREIGN_ORIGIN } });
			const preflight = await app.inject({
				method: "OPTIONS",
				url: "/auth/login",
				headers: { origin: FOREIGN_ORIGIN, "access-control-request-method": "POST" },
			});

			expect(simple.headers["access-control-allow-origin"]).toBeUndefined();
			expect(preflight.headers["access-control-allow-origin"]).toBeUndefined();
		});

		it("recusa requisição de escrita vinda de origem desconhecida", async () => {
			const user = await createUser();

			const response = await app.inject({
				method: "POST",
				url: "/auth/login",
				headers: { origin: FOREIGN_ORIGIN },
				payload: { email: user.email, password: "qualquer-senha" },
			});

			expect(response.statusCode).toBe(403);
			expect(response.headers["set-cookie"]).toBeUndefined();
		});

		it("aceita requisição de escrita da origem configurada e da própria API", async () => {
			const fromFront = await app.inject({ method: "POST", url: "/auth/signout", headers: { origin: ALLOWED_ORIGIN } });
			const fromDocs = await app.inject({
				method: "POST",
				url: "/auth/signout",
				headers: { origin: "http://localhost:3000", host: "localhost:3000" },
			});

			expect(fromFront.statusCode).toBe(200);
			expect(fromDocs.statusCode).toBe(200);
		});
	});

	describe("cabeçalhos", () => {
		it("envia os cabeçalhos de proteção do helmet", async () => {
			const response = await app.inject({ method: "GET", url: "/health" });

			expect(response.headers["x-content-type-options"]).toBe("nosniff");
			expect(response.headers["x-frame-options"]).toBeDefined();
			expect(response.headers["x-powered-by"]).toBeUndefined();
		});
	});

	describe("limite de requisições", () => {
		it("bloqueia a 11ª tentativa de login em um minuto", async () => {
			const limitedApp = await buildApp();

			try {
				const statusCodes: number[] = [];

				for (let attempt = 0; attempt < 11; attempt += 1) {
					const response = await limitedApp.inject({
						method: "POST",
						url: "/auth/login",
						payload: { email: "ninguem@example.com", password: "senha-errada-123" },
					});

					statusCodes.push(response.statusCode);
				}

				expect(statusCodes.slice(0, 10)).toEqual(Array(10).fill(401));
				expect(statusCodes[10]).toBe(429);
			} finally {
				await limitedApp.close();
			}
		});

		it("bloqueia o 6º cadastro em um minuto", async () => {
			const limitedApp = await buildApp();

			try {
				let lastStatus = 0;

				for (let attempt = 0; attempt < 6; attempt += 1) {
					const response = await limitedApp.inject({
						method: "POST",
						url: "/auth/register",
						payload: {
							firstName: "Pessoa",
							lastName: "Limite",
							email: `limite${attempt}@example.com`,
							password: "senha-forte-123",
						},
					});

					lastStatus = response.statusCode;
				}

				expect(lastStatus).toBe(429);
				expect(await prisma.user.count()).toBe(5);
			} finally {
				await limitedApp.close();
			}
		});
	});

	describe("configuração", () => {
		afterEach(() => {
			vi.unstubAllEnvs();
			vi.resetModules();
		});

		it("não sobe com JWT_SECRET curto", async () => {
			vi.resetModules();
			vi.stubEnv("JWT_SECRET", "curto");

			await expect(import("../config/env")).rejects.toThrow(/JWT_SECRET/);
		});

		it("não sobe sem DATABASE_URL", async () => {
			vi.resetModules();
			vi.stubEnv("DATABASE_URL", "");

			await expect(import("../config/env")).rejects.toThrow(/DATABASE_URL/);
		});

		it("em produção usa cookie Secure, SameSite=None e Partitioned e restringe a origem ao front publicado", async () => {
			vi.resetModules();
			vi.stubEnv("NODE_ENV", "production");
			vi.stubEnv("JWT_SECRET", TEST_JWT_SECRET);
			vi.stubEnv("CORS_ORIGINS", "");
			vi.stubEnv("TRUST_PROXY", "");
			vi.stubEnv("AUTH_COOKIE_SAMESITE", "");

			const { env } = await import("../config/env");
			const { setAuthCookie } = await import("../utils/auth-cookie");

			const setCookie = vi.fn();

			setAuthCookie({ setCookie } as never, "token-de-teste");

			expect(setCookie).toHaveBeenCalledWith(
				"techstation.token",
				"token-de-teste",
				expect.objectContaining({ httpOnly: true, secure: true, sameSite: "none", partitioned: true, path: "/" })
			);
			expect(env.corsOrigins).toEqual(["https://techstation-ecommerce.vercel.app"]);
			expect(env.trustProxy).toBe("loopback,linklocal,uniquelocal");
		});
	});
});
