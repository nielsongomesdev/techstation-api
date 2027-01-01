import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { OAuth2Client } from "google-auth-library";
import { AuthRequest, RegisterRequest } from "../types";
import { env } from "../config/env";
import { prisma } from "../utils/prisma";
import { publicUserSelect } from "../utils/user-select";
import { AppError, ConflictError, UnauthorizedError } from "../utils/errors";

const PASSWORD_HASH_COST = 12;

const INVALID_CREDENTIALS_MESSAGE = "As credenciais estão incorretas.";

const timingEqualizerHash = bcrypt.hashSync(randomBytes(32).toString("hex"), PASSWORD_HASH_COST);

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

	const hashedPassword = await bcrypt.hash(payload.password, PASSWORD_HASH_COST);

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

	const isValidPassword = await bcrypt.compare(data.password, user?.password ?? timingEqualizerHash);

	if (!user || !user.password || !isValidPassword) {
		throw new UnauthorizedError(INVALID_CREDENTIALS_MESSAGE);
	}

	const { password, ...userWithoutPassword } = user;

	return userWithoutPassword;
};

const googleClient = new OAuth2Client(env.googleClientId);

export const loginWithGoogle = async (credential: string) => {
	if (!env.googleClientId) {
		throw new AppError("Login com Google indisponível", 503);
	}

	const ticket = await googleClient
		.verifyIdToken({
			idToken: credential,
			audience: env.googleClientId,
		})
		.catch(() => {
			throw new UnauthorizedError("Token do Google inválido");
		});

	const payload = ticket.getPayload();

	if (!payload || !payload.email || payload.email_verified !== true) {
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
