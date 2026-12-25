const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL || "http://localhost:3000";

/** The link a coach sends to a client. The token is in the fragment, so it stays out of logs. */
export const inviteUrl = (token: string) => `${WEB_URL}/invite#${token}`;
