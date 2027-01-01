import { FastifyRequest } from "fastify";
import { authenticate } from "./auth.middleware";
import { ForbiddenError } from "../utils/errors";

export const requireAdmin = async (request: FastifyRequest): Promise<void> => {
	await authenticate(request);

	if (request.user.role !== "ADMIN") {
		throw new ForbiddenError("Acesso negado. Requer permissão de administrador.");
	}
};
