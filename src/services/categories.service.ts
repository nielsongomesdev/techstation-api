import { Prisma } from "@prisma/client";
import { prisma } from "../utils/prisma";
import { CategoryFilters, CreateCategory, UpdateCategory } from "../types";
import { ConflictError, NotFoundError } from "../utils/errors";

export const getCategories = async (filters: CategoryFilters) => {
	const { search, slug, page = 1, limit = 10 } = filters;

	const where: Prisma.CategoryWhereInput = {
		active: true,
	};

	if (slug && slug.trim()) {
		where.slug = slug.trim().toLowerCase();
	}

	if (search && search.trim()) {
		where.name = {
			contains: search,
			mode: "insensitive",
		};
	}

	const [categories, total] = await Promise.all([
		prisma.category.findMany({
			where,
			skip: (page - 1) * limit,
			take: limit,
			orderBy: {
				name: "asc",
			},
		}),
		prisma.category.count({ where }),
	]);

	return {
		data: categories,
		total,
		page,
		limit,
		totalPages: Math.ceil(total / limit),
	};
};

export const getCategoryById = async (id: number) => {
	const category = await prisma.category.findUnique({
		where: { id },
	});

	if (!category) {
		throw new NotFoundError("Categoria não encontrada");
	}

	return category;
};

export const createCategory = async (data: CreateCategory) => {
	const existingCategory = await prisma.category.findUnique({
		where: { slug: data.slug },
	});

	if (existingCategory) {
		throw new ConflictError("Slug já existe. Escolha outro nome para a categoria.");
	}

	return prisma.category.create({ data });
};

export const updateCategory = async (id: number, data: UpdateCategory) => {
	const existingCategory = await prisma.category.findUnique({
		where: { id },
	});

	if (!existingCategory) {
		throw new NotFoundError("Categoria não encontrada");
	}

	if (data.slug) {
		const slugExists = await prisma.category.findUnique({
			where: { slug: data.slug },
		});

		if (slugExists && slugExists.id !== id) {
			throw new ConflictError("Slug já existe. Escolha outro nome para a categoria.");
		}
	}

	return prisma.category.update({
		where: { id },
		data,
	});
};

export const deleteCategory = async (id: number) => {
	const existingCategory = await prisma.category.findUnique({
		where: { id },
	});

	if (!existingCategory) {
		throw new NotFoundError("Categoria não encontrada");
	}

	await prisma.$transaction([
		prisma.product.updateMany({
			where: { categoryId: id },
			data: { active: false },
		}),
		prisma.category.update({
			where: { id },
			data: { active: false },
		}),
	]);
};
