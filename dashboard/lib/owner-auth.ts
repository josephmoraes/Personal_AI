import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "../db";
import { appUsers } from "../db/schema";
import { getChatGPTUser, type ChatGPTUser } from "../app/chatgpt-auth";

const OWNER_ID = "owner";

export async function requireOwnerAccess(): Promise<ChatGPTUser | null> {
  if (process.env.NODE_ENV !== "production") {
    return { userId: "local-owner", displayName: "Usuário", email: "local@personal.ai", fullName: "Usuário" };
  }

  const authenticated = await getChatGPTUser();
  if (!authenticated) return null;
  const db = getDb();
  let [owner] = await db.select().from(appUsers).where(eq(appUsers.id, OWNER_ID)).limit(1);
  if (!owner) {
    const now = new Date();
    await db.insert(appUsers).values({ id: OWNER_ID, name: authenticated.displayName, email: authenticated.email, externalAuthId: authenticated.userId, role: "owner", permissions: "*", status: "active", createdAt: now, updatedAt: now });
    return authenticated;
  }
  if (owner.status !== "active") return null;
  if (!owner.externalAuthId) {
    await db.update(appUsers).set({ externalAuthId: authenticated.userId, email: authenticated.email, name: authenticated.displayName, updatedAt: new Date() }).where(and(eq(appUsers.id, OWNER_ID), isNull(appUsers.externalAuthId)));
    [owner] = await db.select().from(appUsers).where(eq(appUsers.id, OWNER_ID)).limit(1);
  }
  return owner?.externalAuthId === authenticated.userId ? authenticated : null;
}
