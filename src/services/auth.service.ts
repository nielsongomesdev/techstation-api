import { AuthRequest, RegisterRequest } from "../types";
import { prisma } from "../utils/prisma";
import bcrypt from "bcrypt";
import { OAuth2Client } from "google-auth-library";
import { ConflictError, UnauthorizedError } from "../utils/errors";

const publicUserSelect = {
	id: true,
	firstName: true,
	lastName: true,
	email: true,
	cpf: true,
	birthDate: true,
	phone: true,
	role: true,
	createdAt: true,
} as const;

export const registerUser = async (payload: RegisterRequest) => {
	const emailInUse = await prisma.user.findUnique({
		where: { email: payload.email },
		select: { id: true },
	});

	if (emailInUse) {
		throw new ConflictError("E-mail já cadastrado");
	}

	if (payload.cpf) {
		const cpfInUse = await prisma.user.findUnique({
			where: { cpf: payload.cpf },
			select: { id: true },
		});

		if (cpfInUse) {
			throw new ConflictError("CPF já cadastrado");
		}
	}

	const hashedPassword = await bcrypt.hash(payload.password, 10);

	return prisma.user.create({
		data: {
			firstName: payload.firstName,
			lastName: payload.lastName,
			email: payload.email,
			password: hashedPassword,
			cpf: payload.cpf,
			birthDate: payload.birthDate ? new Date(payload.birthDate) : undefined,
			phone: payload.phone,
			role: "USER",
		},
		select: publicUserSelect,
	});
};

export const loginUser = async (data: AuthRequest) => {
	const user = await prisma.user.findUnique({
		where: { email: data.email },
		select: { ...publicUserSelect, password: true },
	});

	if (!user || !user.password) {
		throw new UnauthorizedError("As credenciais estão incorretas.");
	}

	const isValidPassword = await bcrypt.compare(data.password, user.password);

	if (!isValidPassword) {
		throw new UnauthorizedError("As credenciais estão incorretas.");
	}

	const { password, ...userWithoutPassword } = user;

	return userWithoutPassword;
};

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

export const loginWithGoogle = async (credential: string) => {
	const ticket = await googleClient
		.verifyIdToken({
			idToken: credential,
			audience: process.env.GOOGLE_CLIENT_ID,
		})
		.catch(() => {
			throw new UnauthorizedError("Token do Google inválido");
		});

	const payload = ticket.getPayload();

	if (!payload || !payload.email) {
		throw new UnauthorizedError("Token do Google inválido");
	}

	const { email, given_name, family_name } = payload;

	const existingUser = await prisma.user.findUnique({
		where: { email },
		select: publicUserSelect,
	});

	if (existingUser) {
		return existingUser;
	}

	return prisma.user.create({
		data: {
			firstName: given_name || "",
			lastName: family_name || "",
			email,
			role: "USER",
		},
		select: publicUserSelect,
	});
};
