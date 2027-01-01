import { FastifyRequest } from "fastify";
import { prisma } from "../utils/prisma";
import { publicUserSelect } from "../utils/user-select";
import { UnauthorizedError } from "../utils/errors";

const INVALID_SESSION_MESSAGE = "Token inválido ou expirado";

export const authenticate = async (request: FastifyRequest): Promise<void> => {
	let userId: unknown;

	try {
		const payload = await request.jwtVerify<{ userId?: unknown }>();
		userId = payload.userId;
	} catch {
		throw new UnauthorizedError(INVALID_SESSION_MESSAGE);
	}

	if (typeof userId !== "number" || !Number.isInteger(userId)) {
		throw new UnauthorizedError(INVALID_SESSION_MESSAGE);
	}

	const user = await prisma.user.findUnique({
		where: { id: userId },
		select: publicUserSelect,
	});

	if (!user) {
		throw new UnauthorizedError(INVALID_SESSION_MESSAGE);
	}

	request.user = user;
};
