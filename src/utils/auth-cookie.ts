import { FastifyReply } from "fastify";

export const AUTH_COOKIE_NAME = "techstation.token";

const ONE_DAY_IN_SECONDS = 60 * 60 * 24;

const baseCookieOptions = () => ({
	httpOnly: true,
	secure: process.env.NODE_ENV === "production",
	sameSite: "lax" as const,
	path: "/",
});

export const setAuthCookie = (reply: FastifyReply, token: string) => {
	reply.setCookie(AUTH_COOKIE_NAME, token, {
		...baseCookieOptions(),
		maxAge: ONE_DAY_IN_SECONDS,
	});
};

export const clearAuthCookie = (reply: FastifyReply) => {
	reply.clearCookie(AUTH_COOKIE_NAME, baseCookieOptions());
};
