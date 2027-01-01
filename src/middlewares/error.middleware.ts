import { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { Prisma } from "@prisma/client";
import z, { ZodError } from "zod";
import { AppError } from "../utils/errors";

export const errorHandler = (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
	if (error instanceof ZodError) {
		return reply.status(400).send({
			message: "Erro de validação (zod)",
			errors: z.treeifyError(error),
		});
	}

	if (error.code === "FST_ERR_VALIDATION") {
		return reply.status(400).send({
			message: "Erro de validação (fastify)",
			errors: error.validation,
		});
	}

	if (error instanceof AppError) {
		return reply.status(error.statusCode).send({ message: error.message });
	}

	if (error instanceof Prisma.PrismaClientKnownRequestError) {
		if (error.code === "P2002") {
			return reply.status(409).send({ message: "Já existe um registro com esses dados" });
		}

		if (error.code === "P2025") {
			return reply.status(404).send({ message: "Registro não encontrado" });
		}
	}

	if (typeof error.statusCode === "number" && error.statusCode >= 400 && error.statusCode < 500) {
		return reply.status(error.statusCode).send({ message: error.message });
	}

	request.log.error(error);

	return reply.status(500).send({ message: "Erro interno do servidor", debug: error.message });
};
