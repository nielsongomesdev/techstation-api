import bcrypt from "bcrypt";
import { FastifyInstance } from "fastify";
import { Prisma, Role } from "@prisma/client";
import { prisma } from "../utils/prisma";
import { AUTH_COOKIE_NAME } from "../utils/auth-cookie";

export const TEST_PASSWORD = "senha-de-teste-123";

let sequence = 0;

const nextSequence = () => {
	sequence += 1;

	return sequence;
};

export const resetDatabase = async (): Promise<void> => {
	await prisma.$executeRawUnsafe(
		'TRUNCATE TABLE "OrderItem", "Order", "Product", "Category", "User" RESTART IDENTITY CASCADE'
	);
};

export const createUser = async (overrides: Partial<Prisma.UserCreateInput> = {}) => {
	const id = nextSequence();

	return prisma.user.create({
		data: {
			firstName: "Pessoa",
			lastName: `Teste ${id}`,
			email: `pessoa${id}@example.com`,
			password: await bcrypt.hash(TEST_PASSWORD, 4),
			role: Role.USER,
			...overrides,
		},
	});
};

export const createAdmin = () => createUser({ role: Role.ADMIN });

export const createCategory = async (overrides: Partial<Prisma.CategoryCreateInput> = {}) => {
	const id = nextSequence();

	return prisma.category.create({
		data: {
			name: `Categoria ${id}`,
			slug: `categoria-${id}`,
			...overrides,
		},
	});
};

export const createProduct = async (categoryId: number, overrides: Partial<Prisma.ProductUncheckedCreateInput> = {}) => {
	const id = nextSequence();

	return prisma.product.create({
		data: {
			name: `Produto ${id}`,
			slug: `produto-${id}`,
			description: "Produto de teste",
			price: new Prisma.Decimal("100.00"),
			stock: 10,
			colors: ["Preto"],
			sizes: [],
			images: [],
			categoryId,
			...overrides,
		},
	});
};

export const sessionCookieFor = (app: FastifyInstance, userId: number) => ({
	[AUTH_COOKIE_NAME]: app.jwt.sign({ userId }),
});

export const validShippingAddress = {
	cep: "01001000",
	street: "Praça da Sé",
	number: "100",
	neighborhood: "Sé",
	city: "São Paulo",
	state: "SP",
};

export const findAuthCookie = (setCookieHeader: string | string[] | number | undefined): string | undefined => {
	const values = Array.isArray(setCookieHeader) ? setCookieHeader : [String(setCookieHeader ?? "")];

	return values.find((value) => value.startsWith(`${AUTH_COOKIE_NAME}=`));
};
