import z from "zod";

const pageSchema = z.coerce.number().int().min(1, "Página deve ser no mínimo 1").optional();

const limitSchema = z.coerce
	.number()
	.int()
	.min(1, "Limite deve ser no mínimo 1")
	.max(100, "Limite deve ser no máximo 100")
	.optional();

const onlyDigits = (value: string) => value.replace(/\D/g, "");

const emptyToUndefined = (value: string | undefined) => (value === undefined || value.trim() === "" ? undefined : value);

export const idParamSchema = z.object({
	id: z.coerce.number().int().positive("ID inválido"),
});

const MAX_PASSWORD_BYTES = 72;

const fitsPasswordLimit = (value: string) => Buffer.byteLength(value, "utf8") <= MAX_PASSWORD_BYTES;

const emailSchema = z.email("Email inválido").max(254, "Email inválido");

export const loginSchema = z.object({
	email: emailSchema,
	password: z.string().min(1, "Senha é obrigatória").max(256, "Senha inválida"),
});

export const registerSchema = z.object({
	firstName: z.string().trim().min(1, "Nome é obrigatório").max(80, "Nome deve ter no máximo 80 caracteres"),
	lastName: z.string().trim().min(1, "Sobrenome é obrigatório").max(80, "Sobrenome deve ter no máximo 80 caracteres"),
	email: emailSchema,
	password: z
		.string()
		.min(8, "Senha deve ter no mínimo 8 caracteres")
		.refine(fitsPasswordLimit, "Senha deve ter no máximo 72 bytes"),
	cpf: z
		.string()
		.optional()
		.transform((value) => (value ? onlyDigits(value) : undefined))
		.refine((value) => value === undefined || value.length === 11, "CPF deve ter 11 dígitos"),
	birthDate: z
		.string()
		.optional()
		.transform(emptyToUndefined)
		.refine((value) => value === undefined || !Number.isNaN(Date.parse(value)), "Data de nascimento inválida"),
	phone: z.string().max(20, "Telefone inválido").optional().transform(emptyToUndefined),
});

export const productFiltersSchema = z.object({
	page: pageSchema,
	limit: limitSchema,
	minPrice: z.coerce.number().nonnegative("Preço mínimo deve ser positivo").optional(),
	maxPrice: z.coerce.number().nonnegative("Preço máximo deve ser positivo").optional(),
	search: z.string().optional(),
	categoryId: z.coerce.number().int().optional(),
	categorySlug: z.string().optional(),
	sortBy: z.enum(["price", "name", "createdAt"]).optional(),
	sortOrder: z.enum(["asc", "desc"]).optional(),
});

export const categoryFiltersSchema = z.object({
	page: pageSchema,
	limit: limitSchema,
	search: z.string().optional(),
	slug: z.string().optional(),
});

export const createCategorySchema = z.object({
	name: z.string().min(1, "Nome é obrigatório"),
	description: z.string().optional(),
	slug: z.string().min(1, "Slug é obrigatório"),
	active: z.boolean(),
});

export const updateCategorySchema = z.object({
	name: z.string().min(1, "Nome é obrigatório").optional(),
	description: z.string().optional(),
	slug: z.string().min(1, "Slug é obrigatório").optional(),
	active: z.boolean().optional(),
});

export const createProductSchema = z.object({
	name: z.string().min(1, "Nome é obrigatório"),
	description: z.string().min(1, "Descrição é obrigatória"),
	price: z.number().nonnegative("Preço deve ser positivo"),
	colors: z.array(z.string()).optional(),
	sizes: z.array(z.string()).optional(),
	slug: z.string().min(1, "Slug é obrigatório"),
	stock: z.number().int().nonnegative("Estoque deve ser positivo"),
	active: z.boolean(),
	images: z.array(z.string()).optional(),
	categoryId: z.number().int().min(1, "ID de categoria inválido"),
}); 

export const updateProductSchema = z.object({
	name: z.string().min(1, "Nome é obrigatório").optional(),
	description: z.string().min(1, "Descrição é obrigatória").optional(),
	price: z.number().nonnegative("Preço deve ser positivo").optional(),
	colors: z.array(z.string()).optional(),
	sizes: z.array(z.string()).optional(),
	slug: z.string().min(1, "Slug é obrigatório").optional(),
	stock: z.number().int().nonnegative("Estoque deve ser positivo").optional(),
	active: z.boolean().optional(),
	images: z.array(z.string()).optional(),
	categoryId: z.number().int().min(1, "ID de categoria inválido").optional(),
});

export const orderFiltersSchema = z.object({
	page: pageSchema,
	limit: limitSchema,
	status: z.enum(["PENDING", "PAID", "SHIPPED", "DELIVERED", "CANCELLED"]).optional(),
	userId: z.coerce.number().int().optional(),
	startDate: z.string().optional(),
	endDate: z.string().optional(),
});

export const createOrderItemSchema = z.object({
	productId: z.number().int().min(1, "ID do produto inválido"),
	quantity: z.number().int().min(1, "Quantidade deve ser no mínimo 1").max(100, "Quantidade deve ser no máximo 100"),
	size: z.string().optional(),
});

export const createOrderSchema = z.object({
	items: z.array(createOrderItemSchema).min(1, "Pedido deve ter pelo menos um item").max(50, "Pedido deve ter no máximo 50 itens"),
	shippingAddress: z.object({
		cep: z.string().regex(/^\d{8}$/, "CEP deve ter 8 dígitos"),
		street: z.string().min(1, "Rua é obrigatória"),
		number: z.string().min(1, "Número é obrigatório"),
		complement: z.string().optional(),
		neighborhood: z.string().min(1, "Bairro é obrigatório"),
		city: z.string().min(1, "Cidade é obrigatória"),
		state: z.string().length(2, "Estado deve ter 2 caracteres"),
		country: z.string().default("BR"),
	}),
	paymentMethod: z.string().min(1, "Método de pagamento é obrigatório").max(40, "Método de pagamento inválido"),
});

export const updateOrderSchema = z.object({
	status: z.enum(["PENDING", "PAID", "SHIPPED", "DELIVERED", "CANCELLED"]).optional(),
	shippingAddress: z.object({
		cep: z.string().regex(/^\d{8}$/, "CEP deve ter 8 dígitos"),
		street: z.string().min(1, "Rua é obrigatória"),
		number: z.string().min(1, "Número é obrigatório"),
		complement: z.string().optional(),
		neighborhood: z.string().min(1, "Bairro é obrigatório"),
		city: z.string().min(1, "Cidade é obrigatória"),
		state: z.string().length(2, "Estado deve ter 2 caracteres"),
		country: z.string().default("BR"),
	}).optional(),
});