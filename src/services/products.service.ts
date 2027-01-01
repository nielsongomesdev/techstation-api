import { Prisma } from "@prisma/client";
import { prisma } from "../utils/prisma";
import { CreateProduct, ProductFilters, UpdateProduct } from "../types";
import { BadRequestError, ConflictError, NotFoundError } from "../utils/errors";

const ensureActiveCategory = async (categoryId: number) => {
	const category = await prisma.category.findUnique({
		where: { id: categoryId },
	});

	if (!category || !category.active) {
		throw new BadRequestError("Categoria não encontrada ou inativa");
	}
};

export const getProducts = async (filter: ProductFilters) => {
	const { minPrice, maxPrice, search, categoryId, categorySlug, sortBy, sortOrder, page = 1, limit = 10 } = filter;

	const where: Prisma.ProductWhereInput = { active: true };

	if (categoryId) {
		where.categoryId = categoryId;
	}

	if (categorySlug) {
		where.category = { slug: categorySlug, active: true };
	}

	if (minPrice !== undefined || maxPrice !== undefined) {
		where.price = {
			...(minPrice !== undefined ? { gte: minPrice } : {}),
			...(maxPrice !== undefined ? { lte: maxPrice } : {}),
		};
	}

	if (search && search.trim()) {
		where.OR = [
			{ name: { contains: search, mode: "insensitive" } },
			{ description: { contains: search, mode: "insensitive" } },
		];
	}

	const orderBy: Prisma.ProductOrderByWithRelationInput = sortBy ? { [sortBy]: sortOrder || "asc" } : { id: "asc" };

	const [products, total] = await Promise.all([
		prisma.product.findMany({
			where,
			orderBy,
			skip: (page - 1) * limit,
			take: limit,
		}),
		prisma.product.count({ where }),
	]);

	return {
		data: products,
		total,
		page,
		limit,
		totalPages: Math.ceil(total / limit),
	};
};

export const getProductById = async (id: number) => {
	const product = await prisma.product.findFirst({
		where: { id, active: true },
		include: {
			category: true,
		},
	});

	if (!product) {
		throw new NotFoundError("Produto não encontrado");
	}

	return product;
};

export const createProduct = async (data: CreateProduct) => {
	await ensureActiveCategory(data.categoryId);

	const existingProduct = await prisma.product.findUnique({
		where: { slug: data.slug },
	});

	if (existingProduct) {
		throw new ConflictError("Slug já existe. Escolha outro nome para o produto.");
	}

	return prisma.product.create({ data });
};

export const updateProduct = async (id: number, data: UpdateProduct) => {
	const existingProduct = await prisma.product.findUnique({
		where: { id },
	});

	if (!existingProduct) {
		throw new NotFoundError("Produto não encontrado");
	}

	if (data.categoryId !== undefined) {
		await ensureActiveCategory(data.categoryId);
	}

	if (data.slug) {
		const slugExists = await prisma.product.findUnique({
			where: { slug: data.slug },
		});

		if (slugExists && slugExists.id !== id) {
			throw new ConflictError("Slug já existe. Escolha outro nome para o produto.");
		}
	}

	return prisma.product.update({
		where: { id },
		data,
	});
};

export const deleteProduct = async (id: number) => {
	const existingProduct = await prisma.product.findUnique({
		where: { id },
	});

	if (!existingProduct) {
		throw new NotFoundError("Produto não encontrado");
	}

	await prisma.product.update({
		where: { id },
		data: { active: false },
	});
};
