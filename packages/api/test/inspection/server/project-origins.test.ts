import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  createLocalRepositories,
  createServerServiceFoundation,
  createSqliteRepositories,
  migrateSqliteRepositories,
  type ServerRepositories,
  type ServiceContext,
  type SetProjectOriginsInput,
} from "../../../src/inspection/server/index.js";
import { OPERATOR_SECRET, ORIGIN, retainFixture, setupFoundation } from "./service-fixtures.js";

const extension = "chrome-extension://adlolmkppldeehnkjomifaceflibfbai";
const subject = "http://127.0.0.1:5440";

describe("operator project Origin management", () => {
  for (const kind of ["file", "sqlite"] as const) {
    it(`${kind}: updates the same project once and retains credentials/history and replay across restart`, async () => {
      const directory = await mkdtemp(join(tmpdir(), "project-origins-"));
      const filename = join(directory, "inspection.sqlite");
      if (kind === "sqlite") await migrateSqliteRepositories({ filename });
      const repositories = () =>
        kind === "sqlite"
          ? createSqliteRepositories({ filename })
          : createLocalRepositories({ directory });
      const f = await setupFoundation(repositories());
      let app = f.app;
      try {
        await retainFixture(f);
        const credentials = await app.auth.listCredentials(f.context);
        const history = await app.issues.listHistory(f.context, f.review.id);
        const input: SetProjectOriginsInput = {
          mutationId: "add-browser-origin",
          expectedRevision: f.project.revision,
          allowedOrigins: [...f.project.allowedOrigins, extension],
        };
        const [first, concurrent] = await Promise.all([
          app.projects.setOrigins(f.operator, f.project.id, input),
          app.projects.setOrigins(f.operator, f.project.id, input),
        ]);
        expect(first).toEqual({ ...f.project, allowedOrigins: input.allowedOrigins, revision: 2 });
        expect(concurrent).toEqual(first);
        expect(
          (await app.activity(f.context)).records.filter((row) => row.type === "project-origins"),
        ).toHaveLength(1);
        await expect(
          app.projects.setOrigins(f.operator, f.project.id, {
            ...input,
            mutationId: "stale-revision",
          }),
        ).rejects.toMatchObject({ code: "conflict" });
        await expect(
          app.projects.setOrigins(f.operator, f.project.id, {
            ...input,
            allowedOrigins: [...input.allowedOrigins, subject],
          }),
        ).rejects.toMatchObject({ code: "conflict" });
        const next = await app.projects.setOrigins(f.operator, f.project.id, {
          mutationId: "add-subject",
          expectedRevision: first.revision,
          allowedOrigins: [...first.allowedOrigins, subject],
        });
        expect(next.revision).toBe(3);
        await app.dispose();
        app = createServerServiceFoundation({
          repositories: repositories(),
          operatorSecret: OPERATOR_SECRET,
          clock: { now: () => 1_000_000 },
        });
        await app.open();
        const operator = app.authenticateOperator(OPERATOR_SECRET);
        const context = await app.authenticate(f.credential.token);
        expect(await app.projects.setOrigins(operator, f.project.id, input)).toEqual(first);
        expect(await app.projects.get(context)).toEqual(next);
        expect(await app.auth.listCredentials(context)).toEqual(credentials);
        expect(await app.issues.listHistory(context, f.review.id)).toEqual(history);
        expect((await app.reviews.list(context)).records).toContainEqual(f.review);
        expect(
          (await app.activity(context)).records.filter((row) => row.type === "project-origins"),
        ).toHaveLength(2);
        const ticket = await app.auth.issueTicket(context, { role: "client", origin: extension });
        expect(
          (await app.auth.redeemTicket(ticket.ticket, "client", extension)).binding.projectId,
        ).toBe(f.project.id);
      } finally {
        await app.dispose();
        await rm(directory, { recursive: true, force: true });
      }
    });
  }

  it("requires the issuing foundation's operator provenance even for project admin credentials", async () => {
    const f = await setupFoundation(createLocalRepositories());
    const other = await setupFoundation(createLocalRepositories());
    const input = {
      mutationId: "operator-only",
      expectedRevision: 1,
      allowedOrigins: [ORIGIN, extension],
    };
    try {
      await expect(f.app.projects.setOrigins(f.context, f.project.id, input)).rejects.toMatchObject(
        { code: "forbidden" },
      );
      for (const context of [{ ...f.operator } as ServiceContext, other.operator]) {
        await expect(f.app.projects.setOrigins(context, f.project.id, input)).rejects.toMatchObject(
          { code: "unauthenticated" },
        );
      }
      expect(await f.app.projects.get(f.context)).toEqual(f.project);
    } finally {
      await f.app.dispose();
      await other.app.dispose();
    }
  });

  it("validates full lists and revisions before effects and retains existing origin normalization", async () => {
    const f = await setupFoundation(createLocalRepositories());
    const input = {
      mutationId: "validation",
      expectedRevision: 1,
      allowedOrigins: [ORIGIN, extension],
    };
    try {
      for (const allowedOrigins of [
        ["https://example.com/path"],
        ["https://example.com/"],
        ["chrome-extension://invalid"],
        ["null"],
        Array(33).fill(ORIGIN),
      ]) {
        await expect(
          f.app.projects.setOrigins(f.operator, f.project.id, { ...input, allowedOrigins }),
        ).rejects.toMatchObject({ code: "invalid-input" });
      }
      for (const expectedRevision of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
        await expect(
          f.app.projects.setOrigins(f.operator, f.project.id, { ...input, expectedRevision }),
        ).rejects.toMatchObject({ code: "invalid-input" });
      }
      await expect(
        f.app.projects.setOrigins(f.operator, f.project.id, { ...input, mutationId: "" }),
      ).rejects.toMatchObject({ code: "invalid-input" });
      expect(await f.app.projects.get(f.context)).toEqual(f.project);
      const updated = await f.app.projects.setOrigins(f.operator, f.project.id, {
        ...input,
        allowedOrigins: [ORIGIN, extension, ORIGIN],
      });
      expect(updated.allowedOrigins).toEqual([ORIGIN, extension]);
    } finally {
      await f.app.dispose();
    }
  });

  it("rolls back project, activity and mutation together on failed commit", async () => {
    const original = createLocalRepositories();
    let fail = false;
    const repositories: ServerRepositories = {
      ...original,
      transaction: (scope, work) =>
        original.transaction(scope, async (tx) => {
          const result = await work(tx);
          if (fail) throw new Error("injected commit failure");
          return result;
        }),
    };
    const f = await setupFoundation(repositories);
    const input = {
      mutationId: "commit",
      expectedRevision: 1,
      allowedOrigins: [ORIGIN, extension],
    };
    const invalidations: unknown[] = [];
    f.app.subscribeInvalidation((change) => invalidations.push(change));
    try {
      fail = true;
      await expect(f.app.projects.setOrigins(f.operator, f.project.id, input)).rejects.toThrow(
        "injected commit failure",
      );
      expect(await f.app.projects.get(f.context)).toEqual(f.project);
      expect(
        (await f.app.activity(f.context)).records.filter((row) => row.type === "project-origins"),
      ).toHaveLength(0);
      expect(invalidations).toHaveLength(0);
      fail = false;
      expect((await f.app.projects.setOrigins(f.operator, f.project.id, input)).revision).toBe(2);
      expect(invalidations).toEqual([{ projectId: f.project.id }]);
    } finally {
      await f.app.dispose();
    }
  });

  it("uses current full-list policy for tickets, permits disabled-project administration and expires replay without reapplying", async () => {
    let now = 1_000_000;
    const repositories = createLocalRepositories();
    const f = await setupFoundation(repositories, { now: () => now });
    try {
      const pending = await f.app.auth.issueTicket(f.context, { role: "client", origin: ORIGIN });
      const input = {
        mutationId: "replace-origins",
        expectedRevision: 1,
        allowedOrigins: [extension],
      };
      const updated = await f.app.projects.setOrigins(f.operator, f.project.id, input);
      await expect(f.app.auth.redeemTicket(pending.ticket, "client", ORIGIN)).rejects.toMatchObject(
        { code: "unauthenticated" },
      );
      await expect(
        f.app.auth.issueTicket(f.context, { role: "client", origin: ORIGIN }),
      ).rejects.toMatchObject({ code: "forbidden" });
      const disabled = await f.app.projects.setStatus(f.operator, f.project.id, {
        mutationId: "disable",
        expectedRevision: updated.revision,
        status: "disabled",
      });
      const changed = await f.app.projects.setOrigins(f.operator, f.project.id, {
        mutationId: "disabled-origins",
        expectedRevision: disabled.revision,
        allowedOrigins: [extension, ORIGIN],
      });
      expect(changed.status).toBe("disabled");
      now += repositories.limits.mutationLifetimeMs + 1;
      const operator = f.app.authenticateOperator(OPERATOR_SECRET);
      await expect(f.app.projects.setOrigins(operator, f.project.id, input)).rejects.toMatchObject({
        code: "conflict",
      });
      const context = await f.app.forProject(operator, f.project.id);
      expect(await f.app.projects.get(context)).toEqual(changed);
    } finally {
      await f.app.dispose();
    }
  });
});
