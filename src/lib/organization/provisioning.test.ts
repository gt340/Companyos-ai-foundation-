import { beforeEach, describe, expect, it, vi } from "vitest";

const { tx, transaction } = vi.hoisted(() => {
  const tx: any = {
    $queryRaw: vi.fn(),
    promptTemplate: { upsert: vi.fn() },
    agent: { upsert: vi.fn() },
    pipelineStage: {
      count: vi.fn().mockResolvedValue(0),
      createMany: vi.fn(),
    },
    approvalThreshold: {
      count: vi.fn().mockResolvedValue(0),
      createMany: vi.fn(),
    },
  };

  const transaction = vi.fn(
    async (callback: (client: typeof tx) => Promise<void>) => callback(tx)
  );

  return { tx, transaction };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: { $transaction: transaction },
}));

import { provisionOrganizationDefaults } from "./provisioning";

describe("provisionOrganizationDefaults", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tx.pipelineStage.count.mockResolvedValue(0);
    tx.approvalThreshold.count.mockResolvedValue(0);
    transaction.mockImplementation(
      async (callback: (client: typeof tx) => Promise<void>) => callback(tx)
    );
  });

  it("runs all seed writes inside one transaction after taking an organization-scoped advisory lock", async () => {
    await provisionOrganizationDefaults("org-123");

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { maxWait: 10_000, timeout: 20_000 }
    );
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(String(tx.$queryRaw.mock.calls[0][0][0])).toContain(
      "pg_advisory_xact_lock"
    );

    expect(tx.promptTemplate.upsert).toHaveBeenCalled();
    expect(tx.agent.upsert).toHaveBeenCalledTimes(4);
    expect(tx.pipelineStage.createMany).toHaveBeenCalledTimes(1);
    expect(tx.approvalThreshold.createMany).toHaveBeenCalledTimes(1);
  });

  it("takes the lock for each concurrent setup attempt", async () => {
    await Promise.all([
      provisionOrganizationDefaults("org-123"),
      provisionOrganizationDefaults("org-123"),
    ]);

    expect(transaction).toHaveBeenCalledTimes(2);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it("preserves existing pipeline stages and approval rules instead of overwriting configuration", async () => {
    tx.pipelineStage.count.mockResolvedValue(2);
    tx.approvalThreshold.count.mockResolvedValue(3);

    await provisionOrganizationDefaults("org-customized");

    expect(tx.pipelineStage.createMany).not.toHaveBeenCalled();
    expect(tx.approvalThreshold.createMany).not.toHaveBeenCalled();
  });
});
