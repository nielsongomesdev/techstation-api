import "@fastify/jwt";
import { Role } from "@prisma/client";

export interface AuthenticatedUser {
	id: number;
	firstName: string;
	lastName: string;
	email: string;
	cpf: string | null;
	birthDate: Date | null;
	phone: string | null;
	role: Role;
	createdAt: Date;
}

declare module "@fastify/jwt" {
	interface FastifyJWT {
		payload: { userId: number };
		user: AuthenticatedUser;
	}
}
