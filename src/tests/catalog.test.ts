import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { buildApp } from "../app";
import { prisma } from "../utils/prisma";
import { createAdmin, createCategory, createProduct, createUser, resetDatabase, sessionCookieFor } from "./helpers";

describe("catálogo", () => {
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

	describe("GET /products", () => {
		it("lista somente produtos ativos, com paginação", async () => {
			const category = await createCategory();

			await createProduct(category.id, { name: "Teclado A" });
			await createProduct(category.id, { name: "Teclado B" });
			await createProduct(category.id, { name: "Teclado C" });
			await createProduct(category.id, { name: "Fora de linha", active: false });

			const response = await app.inject({ method: "GET", url: "/products?page=1&limit=2" });

			expect(response.statusCode).toBe(200);

			const body = response.json();

			expect(body).toMatchObject({ total: 3, page: 1, limit: 2, totalPages: 2 });
			expect(body.data.map((product: { name: string }) => product.name)).toEqual(["Teclado A", "Teclado B"]);
		});

		it("devolve o preço como número com centavos", async () => {
			const category = await createCategory();

			await createProduct(category.id, { price: new Prisma.Decimal("459.99") });

			const response = await app.inject({ method: "GET", url: "/products" });

			expect(response.json().data[0].price).toBe(459.99);
		});

		it("filtra pela categoria informada no slug", async () => {
			const keyboards = await createCategory({ name: "Teclados", slug: "teclados" });
			const mice = await createCategory({ name: "Mouses", slug: "mouses" });

			await createProduct(keyboards.id, { name: "Teclado" });
			await createProduct(mice.id, { name: "Mouse" });

			const response = await app.inject({ method: "GET", url: "/products?categorySlug=teclados" });

			expect(response.json().total).toBe(1);
			expect(response.json().data[0].name).toBe("Teclado");
		});

		it("filtra por faixa de preço e busca por nome", async () => {
			const category = await createCategory();

			await createProduct(category.id, { name: "Mouse barato", price: new Prisma.Decimal("50.00") });
			await createProduct(category.id, { name: "Mouse caro", price: new Prisma.Decimal("500.00") });

			const byPrice = await app.inject({ method: "GET", url: "/products?minPrice=100&maxPrice=600" });
			const bySearch = await app.inject({ method: "GET", url: "/products?search=BARATO" });

			expect(byPrice.json().data.map((product: { name: string }) => product.name)).toEqual(["Mouse caro"]);
			expect(bySearch.json().data.map((product: { name: string }) => product.name)).toEqual(["Mouse barato"]);
		});

		it("recusa limite acima de 100 e página inválida", async () => {
			const tooMany = await app.inject({ method: "GET", url: "/products?limit=1000" });
			const invalidPage = await app.inject({ method: "GET", url: "/products?page=0" });

			expect(tooMany.statusCode).toBe(400);
			expect(invalidPage.statusCode).toBe(400);
		});
	});

	describe("GET /products/:id", () => {
		it("devolve o produto com a categoria", async () => {
			const category = await createCategory({ name: "Teclados", slug: "teclados" });
			const product = await createProduct(category.id, { name: "Teclado K600" });

			const response = await app.inject({ method: "GET", url: `/products/${product.id}` });

			expect(response.statusCode).toBe(200);
			expect(response.json()).toMatchObject({ id: product.id, name: "Teclado K600" });
		});

		it("responde 404 para produto inexistente ou inativo", async () => {
			const category = await createCategory();
			const inactive = await createProduct(category.id, { active: false });

			const missing = await app.inject({ method: "GET", url: "/products/999999" });
			const hidden = await app.inject({ method: "GET", url: `/products/${inactive.id}` });

			expect(missing.statusCode).toBe(404);
			expect(hidden.statusCode).toBe(404);
		});

		it("responde 400 para identificador inválido", async () => {
			const response = await app.inject({ method: "GET", url: "/products/abc" });

			expect(response.statusCode).toBe(400);
		});
	});

	describe("gestão de produtos", () => {
		const newProduct = (categoryId: number) => ({
			name: "Headset Novo",
			description: "Headset de teste",
			price: 299.9,
			stock: 5,
			active: true,
			categoryId,
		});

		it("recusa criação sem sessão", async () => {
			const category = await createCategory();

			const response = await app.inject({ method: "POST", url: "/products", payload: newProduct(category.id) });

			expect(response.statusCode).toBe(401);
			expect(await prisma.product.count()).toBe(0);
		});

		it("recusa criação por usuário comum", async () => {
			const category = await createCategory();
			const user = await createUser();

			const response = await app.inject({
				method: "POST",
				url: "/products",
				payload: newProduct(category.id),
				cookies: sessionCookieFor(app, user.id),
			});

			expect(response.statusCode).toBe(403);
			expect(await prisma.product.count()).toBe(0);
		});

		it("permite criação por administrador e gera o slug a partir do nome", async () => {
			const category = await createCategory();
			const admin = await createAdmin();

			const response = await app.inject({
				method: "POST",
				url: "/products",
				payload: newProduct(category.id),
				cookies: sessionCookieFor(app, admin.id),
			});

			expect(response.statusCode).toBe(201);

			const stored = await prisma.product.findUniqueOrThrow({ where: { slug: "headset-novo" } });

			expect(stored.price.toString()).toBe("299.9");
			expect(stored.stock).toBe(5);
		});

		it("recusa produto em categoria inexistente e preço negativo", async () => {
			const category = await createCategory();
			const admin = await createAdmin();
			const cookies = sessionCookieFor(app, admin.id);

			const unknownCategory = await app.inject({ method: "POST", url: "/products", payload: newProduct(999999), cookies });
			const negativePrice = await app.inject({
				method: "POST",
				url: "/products",
				payload: { ...newProduct(category.id), price: -1 },
				cookies,
			});

			expect(unknownCategory.statusCode).toBe(400);
			expect(negativePrice.statusCode).toBe(400);
			expect(await prisma.product.count()).toBe(0);
		});

		it("recusa alteração e exclusão por usuário comum", async () => {
			const category = await createCategory();
			const product = await createProduct(category.id);
			const user = await createUser();
			const cookies = sessionCookieFor(app, user.id);

			const update = await app.inject({ method: "PUT", url: `/products/${product.id}`, payload: { stock: 0 }, cookies });
			const remove = await app.inject({ method: "DELETE", url: `/products/${product.id}`, cookies });

			expect(update.statusCode).toBe(403);
			expect(remove.statusCode).toBe(403);

			const stored = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });

			expect(stored).toMatchObject({ stock: 10, active: true });
		});

		it("exclusão por administrador apenas desativa o produto", async () => {
			const category = await createCategory();
			const product = await createProduct(category.id);
			const admin = await createAdmin();

			const response = await app.inject({
				method: "DELETE",
				url: `/products/${product.id}`,
				cookies: sessionCookieFor(app, admin.id),
			});

			expect(response.statusCode).toBe(204);

			const stored = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });

			expect(stored.active).toBe(false);
		});
	});

	describe("categorias", () => {
		it("lista categorias ativas e filtra por slug", async () => {
			await createCategory({ name: "Teclados", slug: "teclados" });
			await createCategory({ name: "Mouses", slug: "mouses" });
			await createCategory({ name: "Antiga", slug: "antiga", active: false });

			const all = await app.inject({ method: "GET", url: "/categories" });
			const bySlug = await app.inject({ method: "GET", url: "/categories?slug=teclados" });
			const unknown = await app.inject({ method: "GET", url: "/categories?slug=nao-existe" });

			expect(all.json().total).toBe(2);
			expect(bySlug.json().data.map((category: { name: string }) => category.name)).toEqual(["Teclados"]);
			expect(unknown.json().total).toBe(0);
		});

		it("só administrador cria categoria", async () => {
			const user = await createUser();
			const admin = await createAdmin();
			const payload = { name: "Cadeiras Gamer", active: true };

			const anonymous = await app.inject({ method: "POST", url: "/categories", payload });
			const asUser = await app.inject({ method: "POST", url: "/categories", payload, cookies: sessionCookieFor(app, user.id) });
			const asAdmin = await app.inject({ method: "POST", url: "/categories", payload, cookies: sessionCookieFor(app, admin.id) });

			expect(anonymous.statusCode).toBe(401);
			expect(asUser.statusCode).toBe(403);
			expect(asAdmin.statusCode).toBe(201);
			expect(await prisma.category.findUnique({ where: { slug: "cadeiras-gamer" } })).not.toBeNull();
		});

		it("recusa categoria com nome repetido", async () => {
			const admin = await createAdmin();

			await createCategory({ name: "Teclados", slug: "teclados" });

			const response = await app.inject({
				method: "POST",
				url: "/categories",
				payload: { name: "Teclados", active: true },
				cookies: sessionCookieFor(app, admin.id),
			});

			expect(response.statusCode).toBe(409);
		});

		it("desativar a categoria desativa também os produtos dela", async () => {
			const admin = await createAdmin();
			const category = await createCategory();
			const other = await createCategory();
			const product = await createProduct(category.id);
			const untouched = await createProduct(other.id);

			const response = await app.inject({
				method: "DELETE",
				url: `/categories/${category.id}`,
				cookies: sessionCookieFor(app, admin.id),
			});

			expect(response.statusCode).toBe(204);
			expect((await prisma.category.findUniqueOrThrow({ where: { id: category.id } })).active).toBe(false);
			expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).active).toBe(false);
			expect((await prisma.product.findUniqueOrThrow({ where: { id: untouched.id } })).active).toBe(true);
		});
	});
});
