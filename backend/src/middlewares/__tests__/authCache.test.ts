import { describe, it, expect, beforeEach, jest } from "@jest/globals";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const mockPrisma = {
  user: {
    findUnique: jest.fn(),
  },
  userSession: {
    findFirst: jest.fn(),
    updateMany: jest.fn(),
    count: jest.fn(),
  },
};

jest.unstable_mockModule("../../utils/prisma.js", () => ({
  prisma: mockPrisma,
}));

const { authenticate, invalidateAuthCache } = await import("../auth.js");
const { JWT_SECRET } = await import("../../config/jwt.js");

describe("Auth Middleware Cache & Security Invalidation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    invalidateAuthCache("user-1");
  });

  it("caches verified user + session across repeated requests to avoid redundant DB queries", async () => {
    (mockPrisma.user.findUnique as any).mockResolvedValue({
      id: "user-1",
      email: "student@gatehub.com",
      role: "student",
      firstName: "A",
      lastName: "B",
      suspended: false,
      deletedAt: null,
      tokenVersion: 1,
    });
    (mockPrisma.userSession.findFirst as any).mockResolvedValue({ id: "sess-1" });
    (mockPrisma.userSession.updateMany as any).mockResolvedValue({ count: 1 });

    const token = jwt.sign(
      { userId: "user-1", email: "student@gatehub.com", role: "student", tokenVersion: 1, sessionId: "sess-1" },
      JWT_SECRET,
      { expiresIn: "15m" }
    );

    const req1: any = { headers: { authorization: `Bearer ${token}` }, query: {} };
    const next1 = jest.fn();
    await authenticate(req1, {} as any, next1);
    expect(next1).toHaveBeenCalledWith();
    expect(req1.user?.id).toBe("user-1");
    expect(mockPrisma.user.findUnique).toHaveBeenCalledTimes(1);

    // Second request within 10s TTL hits auth cache (0 extra DB queries)
    const req2: any = { headers: { authorization: `Bearer ${token}` }, query: {} };
    const next2 = jest.fn();
    await authenticate(req2, {} as any, next2);
    expect(next2).toHaveBeenCalledWith();
    expect(req2.user?.id).toBe("user-1");
    expect(mockPrisma.user.findUnique).toHaveBeenCalledTimes(1);
    expect(mockPrisma.userSession.findFirst).toHaveBeenCalledTimes(1);
  });

  it("immediately rejects revoked or suspended session after invalidateAuthCache()", async () => {
    (mockPrisma.user.findUnique as any).mockResolvedValue({
      id: "user-1",
      email: "student@gatehub.com",
      role: "student",
      firstName: "A",
      lastName: "B",
      suspended: false,
      deletedAt: null,
      tokenVersion: 1,
    });
    (mockPrisma.userSession.findFirst as any).mockResolvedValue({ id: "sess-1" });

    const token = jwt.sign(
      { userId: "user-1", email: "student@gatehub.com", role: "student", tokenVersion: 1, sessionId: "sess-1" },
      JWT_SECRET,
      { expiresIn: "15m" }
    );

    const req1: any = { headers: { authorization: `Bearer ${token}` }, query: {} };
    const next1 = jest.fn();
    await authenticate(req1, {} as any, next1);
    expect(next1).toHaveBeenCalledWith();

    // Simulate admin suspending user or session revocation -> invalidateAuthCache("user-1")
    invalidateAuthCache("user-1");
    (mockPrisma.user.findUnique as any).mockResolvedValue({
      id: "user-1",
      email: "student@gatehub.com",
      role: "student",
      firstName: "A",
      lastName: "B",
      suspended: true,
      deletedAt: null,
      tokenVersion: 1,
    });

    const req2: any = { headers: { authorization: `Bearer ${token}` }, query: {} };
    const next2 = jest.fn();
    await authenticate(req2, {} as any, next2);
    const err = (next2 as any).mock.calls[0][0];
    expect(err?.statusCode).toBe(401);
  });

  it("rejects mismatched role in token immediately", async () => {
    (mockPrisma.user.findUnique as any).mockResolvedValue({
      id: "user-1",
      email: "student@gatehub.com",
      role: "student",
      firstName: "A",
      lastName: "B",
      suspended: false,
      deletedAt: null,
      tokenVersion: 1,
    });
    (mockPrisma.userSession.findFirst as any).mockResolvedValue({ id: "sess-1" });

    const forgedToken = jwt.sign(
      { userId: "user-1", email: "student@gatehub.com", role: "admin", tokenVersion: 1, sessionId: "sess-1" },
      JWT_SECRET,
      { expiresIn: "15m" }
    );

    const req: any = { headers: { authorization: `Bearer ${forgedToken}` }, query: {} };
    const next = jest.fn();
    await authenticate(req, {} as any, next);
    const err = (next as any).mock.calls[0][0];
    expect(err?.statusCode).toBe(401);
  });
});
