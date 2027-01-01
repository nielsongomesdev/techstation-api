import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FastifyInstance } from "fastify";
import { buildApp } from "../app";
import { prisma } from "../utils/prisma";
import { AUTH_COOKIE_NAME } from "../utils/auth-cookie";
import { TEST_PASSWORD, createUser, findAuthCookie, resetDatabase, sessionCookieFor } from "./helpers";

const validRegistration = {
	firstName: "Ana",
	lastName: "Silva",
	email: "ana@example.com",
	password: "senha-forte-123",
	cpf: "529.982.247-25",
	phone: "11999990000",
	birthDate: "1990-05-20",
};

describe("autenticação", () => {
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

	describe("POST /auth/register", () => {
		it("cria o usuário, abre a sessão em cookie HttpOnly e não devolve senha nem token", async () => {
			const response = await app.inject({ method: "POST", url: "/auth/register", payload: validRegistration });

			expect(response.statusCode).toBe(201);

			const body = response.json();

			expect(body.user).toMatchObject({
				firstName: "Ana",
				lastName: "Silva",
				email: "ana@example.com",
				cpf: "52998224725",
				role: "USER",
			});
			expect(body.user).not.toHaveProperty("password");
			expect(body).not.toHaveProperty("token");

			const cookie = findAuthCookie(response.headers["set-cookie"]);

			expect(cookie).toBeDefined();
			expect(cookie).toContain("HttpOnly");
			expect(cookie).toContain("SameSite=Lax");
			expect(cookie).toContain("Max-Age=86400");
		});

		it("guarda a senha com hash bcrypt e nunca em texto puro", async () => {
			await app.inject({ method: "POST", url: "/auth/register", payload: validRegistration });

			const stored = await prisma.user.findUniqueOrThrow({ where: { email: validRegistration.email } });

			expect(stored.password).not.toBe(validRegistration.password);
			expect(stored.password).toMatch(/^\$2[aby]\$12\$/);
		});

		it("ignora tentativa de se cadastrar como administrador", async () => {
			const response = await app.inject({
				method: "POST",
				url: "/auth/register",
				payload: { ...validRegistration, role: "ADMIN" },
			});

			expect(response.statusCode).toBe(201);

			const stored = await prisma.user.findUniqueOrThrow({ where: { email: validRegistration.email } });

			expect(stored.role).toBe("USER");
		});

		it("recusa e-mail já cadastrado", async () => {
			await app.inject({ method: "POST", url: "/auth/register", payload: validRegistration });

			const response = await app.inject({
				method: "POST",
				url: "/auth/register",
				payload: { ...validRegistration, cpf: undefined },
			});

			expect(response.statusCode).toBe(409);
			expect(response.json().message).toBe("E-mail já cadastrado");
		});

		it("recusa CPF já cadastrado", async () => {
			await app.inject({ method: "POST", url: "/auth/register", payload: validRegistration });

			const response = await app.inject({
				method: "POST",
				url: "/auth/register",
				payload: { ...validRegistration, email: "outra@example.com" },
			});

			expect(response.statusCode).toBe(409);
			expect(response.json().message).toBe("CPF já cadastrado");
		});

		it("recusa senha com menos de 8 caracteres", async () => {
			const response = await app.inject({
				method: "POST",
				url: "/auth/register",
				payload: { ...validRegistration, password: "abc1234" },
			});

			expect(response.statusCode).toBe(400);
			expect(await prisma.user.count()).toBe(0);
		});

		it("recusa senha acima de 72 bytes", async () => {
			const response = await app.inject({
				method: "POST",
				url: "/auth/register",
				payload: { ...validRegistration, password: "a".repeat(73) },
			});

			expect(response.statusCode).toBe(400);
		});

		it("recusa cadastro sem campos obrigatórios", async () => {
			const response = await app.inject({
				method: "POST",
				url: "/auth/register",
				payload: { email: "semnome@example.com", password: "senha-forte-123" },
			});

			expect(response.statusCode).toBe(400);
		});

		it("aceita cadastro sem CPF, telefone e data de nascimento", async () => {
			const response = await app.inject({
				method: "POST",
				url: "/auth/register",
				payload: { firstName: "Bia", lastName: "Souza", email: "bia@example.com", password: "senha-forte-123" },
			});

			expect(response.statusCode).toBe(201);
			expect(response.json().user).toMatchObject({ cpf: null, phone: null, birthDate: null });
		});
	});

	describe("POST /auth/login", () => {
		it("entra com credenciais válidas e grava o cookie de sessão", async () => {
			const user = await createUser();

			const response = await app.inject({
				method: "POST",
				url: "/auth/login",
				payload: { email: user.email, password: TEST_PASSWORD },
			});

			expect(response.statusCode).toBe(200);
			expect(response.json().user).toMatchObject({ id: user.id, email: user.email });
			expect(response.json().user).not.toHaveProperty("password");
			expect(findAuthCookie(response.headers["set-cookie"])).toContain("HttpOnly");
		});

		it("devolve a mesma resposta para senha errada e para e-mail inexistente", async () => {
			const user = await createUser();

			const wrongPassword = await app.inject({
				method: "POST",
				url: "/auth/login",
				payload: { email: user.email, password: "senha-errada-123" },
			});

			const unknownEmail = await app.inject({
				method: "POST",
				url: "/auth/login",
				payload: { email: "ninguem@example.com", password: "senha-errada-123" },
			});

			expect(wrongPassword.statusCode).toBe(401);
			expect(unknownEmail.statusCode).toBe(401);
			expect(unknownEmail.json()).toEqual(wrongPassword.json());
			expect(wrongPassword.headers["set-cookie"]).toBeUndefined();
		});

		it("não permite login por senha em conta criada pelo Google", async () => {
			const user = await createUser({ password: null });

			const response = await app.inject({
				method: "POST",
				url: "/auth/login",
				payload: { email: user.email, password: TEST_PASSWORD },
			});

			expect(response.statusCode).toBe(401);
		});

		it("recusa login sem campos obrigatórios", async () => {
			const response = await app.inject({ method: "POST", url: "/auth/login", payload: { email: "ana@example.com" } });

			expect(response.statusCode).toBe(400);
		});
	});

	describe("GET /auth/profile", () => {
		it("devolve o usuário da sessão sem a senha", async () => {
			const user = await createUser();

			const response = await app.inject({
				method: "GET",
				url: "/auth/profile",
				cookies: sessionCookieFor(app, user.id),
			});

			expect(response.statusCode).toBe(200);
			expect(response.json().user).toMatchObject({ id: user.id, email: user.email, role: "USER" });
			expect(response.json().user).not.toHaveProperty("password");
		});

		it("recusa requisição sem sessão", async () => {
			const response = await app.inject({ method: "GET", url: "/auth/profile" });

			expect(response.statusCode).toBe(401);
		});

		it("recusa token adulterado", async () => {
			const user = await createUser();
			const token = app.jwt.sign({ userId: user.id });
			const [header, payload] = token.split(".");

			const response = await app.inject({
				method: "GET",
				url: "/auth/profile",
				cookies: { [AUTH_COOKIE_NAME]: `${header}.${payload}.assinatura-falsa` },
			});

			expect(response.statusCode).toBe(401);
		});

		it("recusa token expirado", async () => {
			const user = await createUser();
			const expiredToken = app.jwt.sign({ userId: user.id }, { expiresIn: 1 });

			await new Promise((resolve) => setTimeout(resolve, 2100));

			const response = await app.inject({
				method: "GET",
				url: "/auth/profile",
				cookies: { [AUTH_COOKIE_NAME]: expiredToken },
			});

			expect(response.statusCode).toBe(401);
		});

		it("recusa sessão de usuário que não existe mais", async () => {
			const user = await createUser();
			const cookies = sessionCookieFor(app, user.id);

			await prisma.user.delete({ where: { id: user.id } });

			const response = await app.inject({ method: "GET", url: "/auth/profile", cookies });

			expect(response.statusCode).toBe(401);
		});

		it("emite token com validade de 24 horas", async () => {
			const user = await createUser();
			const decoded = app.jwt.decode<{ iat: number; exp: number }>(app.jwt.sign({ userId: user.id }));

			expect(decoded).not.toBeNull();
			expect(decoded!.exp - decoded!.iat).toBe(86400);
		});
	});

	describe("POST /auth/signout", () => {
		it("apaga o cookie de sessão", async () => {
			const response = await app.inject({ method: "POST", url: "/auth/signout" });

			expect(response.statusCode).toBe(200);

			const cookie = findAuthCookie(response.headers["set-cookie"]);

			expect(cookie).toContain(`${AUTH_COOKIE_NAME}=;`);
			expect(cookie).toMatch(/Expires=Thu, 01 Jan 1970/);
		});
	});

	describe("POST /auth/google", () => {
		it("recusa requisição sem credencial", async () => {
			const response = await app.inject({ method: "POST", url: "/auth/google", payload: {} });

			expect(response.statusCode).toBe(400);
		});

		it("fica indisponível quando o ID de cliente do Google não está configurado", async () => {
			const response = await app.inject({
				method: "POST",
				url: "/auth/google",
				payload: { credential: "credencial-qualquer" },
			});

			expect(response.statusCode).toBe(503);
			expect(await prisma.user.count()).toBe(0);
		});
	});
});
