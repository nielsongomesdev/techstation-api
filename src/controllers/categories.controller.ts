import { FastifyReply, FastifyRequest } from "fastify";
import { CategoryFilters, CreateCategory, UpdateCategory } from "../types";
import { getCategories, getCategoryById, createCategory, updateCategory, deleteCategory } from "../services/categories.service";
import { categoryFiltersSchema, createCategorySchema, idParamSchema, updateCategorySchema } from "../utils/validators";
import { generateSlug } from "../utils/slug";

export const listCategories = async (request: FastifyRequest<{ Querystring: CategoryFilters }>, reply: FastifyReply) => {
	const filters = categoryFiltersSchema.parse(request.query);
	const result = await getCategories(filters);
	reply.status(200).send(result);
};

export const getCategory = async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
	const { id } = idParamSchema.parse(request.params);
	const category = await getCategoryById(id);
	reply.status(200).send(category);
};

export const createNewCategory = async (request: FastifyRequest<{ Body: CreateCategory }>, reply: FastifyReply) => {
	const body = request.body;

	body.slug = generateSlug(body.name);

	const validate = createCategorySchema.parse(body);
	await createCategory(validate);

	reply.status(201).send({ message: "Categoria criada com sucesso" });
};

export const updateExistingCategory = async (request: FastifyRequest<{ Params: { id: string }; Body: Partial<CreateCategory> }>, reply: FastifyReply) => {
	const { id } = idParamSchema.parse(request.params);
	const body = request.body;

	const validate = updateCategorySchema.parse(body);

	if (validate.name) {
		validate.slug = generateSlug(validate.name);
	}

	const category = await updateCategory(id, validate);
	reply.status(200).send(category);
};

export const deleteExistingCategory = async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
	const { id } = idParamSchema.parse(request.params);
	await deleteCategory(id);
	reply.status(204).send();
};
