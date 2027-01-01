import { FastifyReply } from "fastify";
import { env } from "../config/env";

export const AUTH_COOKIE_NAME = "techstation.token";

export const SESSION_DURATION_IN_SECONDS = 60 * 60 * 24;

const baseCookieOptions = () => {
	const crossSite = env.authCookieSameSite === "none";

	return {
		httpOnly: true,
		secure: env.isProduction || crossSite,
		sameSite: env.authCookieSameSite,
		partitioned: crossSite,
		path: "/",
	};
};

export const setAuthCookie = (reply: FastifyReply, token: string) => {
	reply.setCookie(AUTH_COOKIE_NAME, token, {
		...baseCookieOptions(),
		maxAge: SESSION_DURATION_IN_SECONDS,
	});
};

export const clearAuthCookie = (reply: FastifyReply) => {
	reply.clearCookie(AUTH_COOKIE_NAME, baseCookieOptions());
};
