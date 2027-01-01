import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { buildApp } from "../app";
import { prisma } from "../utils/prisma";
import {
	createAdmin,
	createCategory,
	createProduct,
	createUser,
	resetDatabase,
	sessionCookieFor,
	validShippingAddress,
} from "./helpers";

const orderPayload = (items: Array<{ productId: number; quantity: number; size?: string }>) => ({
	items,
	shippingAddress: validShippingAddress,
	paymentMethod: "pix",
});

describe("pedidos", () => {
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

	const placeOrder = async (userId: number, productId: number, quantity = 1) => {
		const response = await app.inject({
			method: "POST",
			url: "/orders",
			payload: orderPayload([{ productId, quantity }]),
			cookies: sessionCookieFor(app, userId),
		});

		expect(response.statusCode).toBe(201);

		return response.json().orderId as number;
	};

	describe("POST /orders", () => {
		it("recusa pedido sem sessão", async () => {
			const category = await createCategory();
			const product = await createProduct(category.id);

			const response = await app.inject({
				method: "POST",
				url: "/orders",
				payload: orderPayload([{ productId: product.id, quantity: 1 }]),
			});

			expect(response.statusCode).toBe(401);
			expect(await prisma.order.count()).toBe(0);
		});

		it("cria o pedido com total calculado no servidor e baixa o estoque", async () => {
			const user = await createUser();
			const category = await createCategory();
			const keyboard = await createProduct(category.id, { price: new Prisma.Decimal("459.99"), stock: 10 });
			const mouse = await createProduct(category.id, { price: new Prisma.Decimal("0.10"), stock: 5 });

			const response = await app.inject({
				method: "POST",
				url: "/orders",
				payload: {
					...orderPayload([
						{ productId: keyboard.id, quantity: 2 },
						{ productId: mouse.id, quantity: 3 },
					]),
					total: 1,
				},
				cookies: sessionCookieFor(app, user.id),
			});

			expect(response.statusCode).toBe(201);

			const order = await prisma.order.findUniqueOrThrow({
				where: { id: response.json().orderId },
				include: { items: true },
			});

			expect(order.total.toString()).toBe("920.28");
			expect(order.status).toBe("PENDING");
			expect(order.items).toHaveLength(2);
			expect((await prisma.product.findUniqueOrThrow({ where: { id: keyboard.id } })).stock).toBe(8);
			expect((await prisma.product.findUniqueOrThrow({ where: { id: mouse.id } })).stock).toBe(2);
		});

		it("usa o usuário da sessão como dono, ignorando userId enviado no corpo", async () => {
			const owner = await createUser();
			const victim = await createUser();
			const category = await createCategory();
			const product = await createProduct(category.id);

			const response = await app.inject({
				method: "POST",
				url: "/orders",
				payload: { ...orderPayload([{ productId: product.id, quantity: 1 }]), userId: victim.id },
				cookies: sessionCookieFor(app, owner.id),
			});

			expect(response.statusCode).toBe(201);

			const order = await prisma.order.findUniqueOrThrow({ where: { id: response.json().orderId } });

			expect(order.userId).toBe(owner.id);
		});

		it("soma quantidades do mesmo produto antes de conferir o estoque", async () => {
			const user = await createUser();
			const category = await createCategory();
			const product = await createProduct(category.id, { stock: 3 });

			const response = await app.inject({
				method: "POST",
				url: "/orders",
				payload: orderPayload([
					{ productId: product.id, quantity: 2 },
					{ productId: product.id, quantity: 2 },
				]),
				cookies: sessionCookieFor(app, user.id),
			});

			expect(response.statusCode).toBe(409);
			expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(3);
			expect(await prisma.order.count()).toBe(0);
		});

		it("não baixa estoque de nenhum item quando um deles não tem estoque", async () => {
			const user = await createUser();
			const category = await createCategory();
			const available = await createProduct(category.id, { stock: 10 });
			const scarce = await createProduct(category.id, { stock: 1 });

			const response = await app.inject({
				method: "POST",
				url: "/orders",
				payload: orderPayload([
					{ productId: available.id, quantity: 2 },
					{ productId: scarce.id, quantity: 5 },
				]),
				cookies: sessionCookieFor(app, user.id),
			});

			expect(response.statusCode).toBe(409);
			expect((await prisma.product.findUniqueOrThrow({ where: { id: available.id } })).stock).toBe(10);
			expect((await prisma.product.findUniqueOrThrow({ where: { id: scarce.id } })).stock).toBe(1);
		});

		it("não vende além do estoque quando dois pedidos chegam ao mesmo tempo", async () => {
			const first = await createUser();
			const second = await createUser();
			const category = await createCategory();
			const product = await createProduct(category.id, { stock: 1 });

			const responses = await Promise.all(
				[first, second].map((user) =>
					app.inject({
						method: "POST",
						url: "/orders",
						payload: orderPayload([{ productId: product.id, quantity: 1 }]),
						cookies: sessionCookieFor(app, user.id),
					})
				)
			);

			expect(responses.map((response) => response.statusCode).sort()).toEqual([201, 409]);
			expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(0);
			expect(await prisma.order.count()).toBe(1);
		});

		it("recusa produto inexistente, produto inativo e tamanho ausente ou inválido", async () => {
			const user = await createUser();
			const cookies = sessionCookieFor(app, user.id);
			const category = await createCategory();
			const inactive = await createProduct(category.id, { active: false });
			const sized = await createProduct(category.id, { sizes: ["ANSI", "ABNT2"] });

			const missing = await app.inject({
				method: "POST",
				url: "/orders",
				payload: orderPayload([{ productId: 999999, quantity: 1 }]),
				cookies,
			});
			const hidden = await app.inject({
				method: "POST",
				url: "/orders",
				payload: orderPayload([{ productId: inactive.id, quantity: 1 }]),
				cookies,
			});
			const withoutSize = await app.inject({
				method: "POST",
				url: "/orders",
				payload: orderPayload([{ productId: sized.id, quantity: 1 }]),
				cookies,
			});
			const wrongSize = await app.inject({
				method: "POST",
				url: "/orders",
				payload: orderPayload([{ productId: sized.id, quantity: 1, size: "XL" }]),
				cookies,
			});
			const rightSize = await app.inject({
				method: "POST",
				url: "/orders",
				payload: orderPayload([{ productId: sized.id, quantity: 1, size: "ABNT2" }]),
				cookies,
			});

			expect(missing.statusCode).toBe(404);
			expect(hidden.statusCode).toBe(400);
			expect(withoutSize.statusCode).toBe(400);
			expect(wrongSize.statusCode).toBe(400);
			expect(rightSize.statusCode).toBe(201);
		});

		it("recusa quantidade zero, pedido vazio e CEP inválido", async () => {
			const user = await createUser();
			const cookies = sessionCookieFor(app, user.id);
			const category = await createCategory();
			const product = await createProduct(category.id);

			const zero = await app.inject({
				method: "POST",
				url: "/orders",
				payload: orderPayload([{ productId: product.id, quantity: 0 }]),
				cookies,
			});
			const empty = await app.inject({ method: "POST", url: "/orders", payload: orderPayload([]), cookies });
			const badCep = await app.inject({
				method: "POST",
				url: "/orders",
				payload: {
					...orderPayload([{ productId: product.id, quantity: 1 }]),
					shippingAddress: { ...validShippingAddress, cep: "123" },
				},
				cookies,
			});

			expect(zero.statusCode).toBe(400);
			expect(empty.statusCode).toBe(400);
			expect(badCep.statusCode).toBe(400);
			expect(await prisma.order.count()).toBe(0);
		});
	});

	describe("isolamento entre usuários", () => {
		it("usuário comum lista apenas os próprios pedidos, mesmo pedindo os de outro", async () => {
			const ana = await createUser();
			const bia = await createUser();
			const category = await createCategory();
			const product = await createProduct(category.id);

			const anaOrder = await placeOrder(ana.id, product.id);

			await placeOrder(bia.id, product.id);

			const response = await app.inject({
				method: "GET",
				url: `/orders?userId=${bia.id}`,
				cookies: sessionCookieFor(app, ana.id),
			});

			expect(response.statusCode).toBe(200);
			expect(response.json().total).toBe(1);
			expect(response.json().data.map((order: { id: number }) => order.id)).toEqual([anaOrder]);
		});

		it("usuário comum não lê, não altera e não cancela pedido de outro", async () => {
			const ana = await createUser();
			const bia = await createUser();
			const category = await createCategory();
			const product = await createProduct(category.id);
			const anaOrder = await placeOrder(ana.id, product.id);
			const cookies = sessionCookieFor(app, bia.id);

			const read = await app.inject({ method: "GET", url: `/orders/${anaOrder}`, cookies });
			const update = await app.inject({
				method: "PUT",
				url: `/orders/${anaOrder}`,
				payload: { shippingAddress: { ...validShippingAddress, city: "Outra cidade" } },
				cookies,
			});
			const cancel = await app.inject({ method: "DELETE", url: `/orders/${anaOrder}`, cookies });

			expect(read.statusCode).toBe(404);
			expect(update.statusCode).toBe(404);
			expect(cancel.statusCode).toBe(404);

			const stored = await prisma.order.findUniqueOrThrow({ where: { id: anaOrder } });

			expect(stored.status).toBe("PENDING");
			expect(stored.shippingAddress).toMatchObject({ city: "São Paulo" });
		});

		it("dono lê o próprio pedido", async () => {
			const ana = await createUser();
			const category = await createCategory();
			const product = await createProduct(category.id);
			const anaOrder = await placeOrder(ana.id, product.id);

			const response = await app.inject({
				method: "GET",
				url: `/orders/${anaOrder}`,
				cookies: sessionCookieFor(app, ana.id),
			});

			expect(response.statusCode).toBe(200);
			expect(response.json()).toMatchObject({ id: anaOrder, userId: ana.id, status: "PENDING" });
		});

		it("administrador lista e lê pedidos de todos e pode filtrar por usuário", async () => {
			const admin = await createAdmin();
			const ana = await createUser();
			const bia = await createUser();
			const category = await createCategory();
			const product = await createProduct(category.id);
			const anaOrder = await placeOrder(ana.id, product.id);

			await placeOrder(bia.id, product.id);

			const cookies = sessionCookieFor(app, admin.id);
			const all = await app.inject({ method: "GET", url: "/orders", cookies });
			const filtered = await app.inject({ method: "GET", url: `/orders?userId=${ana.id}`, cookies });
			const single = await app.inject({ method: "GET", url: `/orders/${anaOrder}`, cookies });

			expect(all.json().total).toBe(2);
			expect(filtered.json().data.map((order: { id: number }) => order.id)).toEqual([anaOrder]);
			expect(single.statusCode).toBe(200);
		});
	});

	describe("alteração e cancelamento", () => {
		it("dono não muda o status, administrador muda", async () => {
			const admin = await createAdmin();
			const ana = await createUser();
			const category = await createCategory();
			const product = await createProduct(category.id);
			const anaOrder = await placeOrder(ana.id, product.id);

			const byOwner = await app.inject({
				method: "PUT",
				url: `/orders/${anaOrder}`,
				payload: { status: "PAID" },
				cookies: sessionCookieFor(app, ana.id),
			});

			expect(byOwner.statusCode).toBe(403);
			expect((await prisma.order.findUniqueOrThrow({ where: { id: anaOrder } })).status).toBe("PENDING");

			const byAdmin = await app.inject({
				method: "PUT",
				url: `/orders/${anaOrder}`,
				payload: { status: "PAID" },
				cookies: sessionCookieFor(app, admin.id),
			});

			expect(byAdmin.statusCode).toBe(200);
			expect((await prisma.order.findUniqueOrThrow({ where: { id: anaOrder } })).status).toBe("PAID");
		});

		it("dono altera o endereço só enquanto o pedido está pendente", async () => {
			const ana = await createUser();
			const category = await createCategory();
			const product = await createProduct(category.id);
			const anaOrder = await placeOrder(ana.id, product.id);
			const cookies = sessionCookieFor(app, ana.id);
			const payload = { shippingAddress: { ...validShippingAddress, city: "Campinas" } };

			const whilePending = await app.inject({ method: "PUT", url: `/orders/${anaOrder}`, payload, cookies });

			expect(whilePending.statusCode).toBe(200);

			await prisma.order.update({ where: { id: anaOrder }, data: { status: "SHIPPED" } });

			const afterShipping = await app.inject({
				method: "PUT",
				url: `/orders/${anaOrder}`,
				payload: { shippingAddress: { ...validShippingAddress, city: "Santos" } },
				cookies,
			});

			expect(afterShipping.statusCode).toBe(409);
			expect((await prisma.order.findUniqueOrThrow({ where: { id: anaOrder } })).shippingAddress).toMatchObject({
				city: "Campinas",
			});
		});

		it("dono cancela o próprio pedido uma única vez", async () => {
			const ana = await createUser();
			const category = await createCategory();
			const product = await createProduct(category.id);
			const anaOrder = await placeOrder(ana.id, product.id);
			const cookies = sessionCookieFor(app, ana.id);

			const first = await app.inject({ method: "DELETE", url: `/orders/${anaOrder}`, cookies });
			const second = await app.inject({ method: "DELETE", url: `/orders/${anaOrder}`, cookies });

			expect(first.statusCode).toBe(200);
			expect(second.statusCode).toBe(409);
			expect((await prisma.order.findUniqueOrThrow({ where: { id: anaOrder } })).status).toBe("CANCELLED");
		});

		it("pedido entregue não pode ser cancelado", async () => {
			const ana = await createUser();
			const category = await createCategory();
			const product = await createProduct(category.id);
			const anaOrder = await placeOrder(ana.id, product.id);

			await prisma.order.update({ where: { id: anaOrder }, data: { status: "DELIVERED" } });

			const response = await app.inject({
				method: "DELETE",
				url: `/orders/${anaOrder}`,
				cookies: sessionCookieFor(app, ana.id),
			});

			expect(response.statusCode).toBe(409);
		});
	});
});
