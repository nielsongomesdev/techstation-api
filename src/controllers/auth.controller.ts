import { FastifyReply, FastifyRequest } from "fastify";
import z from "zod";
import { loginUser, loginWithGoogle, registerUser } from "../services/auth.service";
import { loginSchema, registerSchema } from "../utils/validators";
import { clearAuthCookie, setAuthCookie } from "../utils/auth-cookie";

const googleLoginSchema = z.object({
	credential: z.string().min(1, "Credencial do Google é obrigatória.").max(4096, "Credencial do Google inválida."),
});

const startSession = (request: FastifyRequest, reply: FastifyReply, userId: number) => {
	const token = request.server.jwt.sign({ userId });

	setAuthCookie(reply, token);
};

export const register = async (request: FastifyRequest, reply: FastifyReply) => {
	const validation = registerSchema.parse(request.body);

	const user = await registerUser(validation);

	startSession(request, reply, user.id);

	reply.status(201).send({ user });
};

export const login = async (request: FastifyRequest, reply: FastifyReply) => {
	const validation = loginSchema.parse(request.body);

	const user = await loginUser(validation);

	startSession(request, reply, user.id);

	reply.status(200).send({ user });
};

export const profile = async (request: FastifyRequest, reply: FastifyReply) =>
	reply.send({ user: request.user });

export const googleLogin = async (request: FastifyRequest, reply: FastifyReply) => {
	const { credential } = googleLoginSchema.parse(request.body);

	const user = await loginWithGoogle(credential);

	startSession(request, reply, user.id);

	reply.status(200).send({ user });
};

export const signOut = async (request: FastifyRequest, reply: FastifyReply) => {
	clearAuthCookie(reply);

	reply.status(200).send({ message: "Usuário deslogado com sucesso" });
};
