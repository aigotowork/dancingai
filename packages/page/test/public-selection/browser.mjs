/** Import into the existing authenticated runner. No launch, source alias, capture or fake RPC. */
import assert from "node:assert/strict";
import { isComponentExplorationResult } from "@dancingai/inspection-contracts/protocol";

export async function registerPublicSelectionSelector(selectors) {
  await selectors.register("public-selection", () => ({
    query(root, selector) {
      return this.queryAll(root, selector)[0] ?? null;
    },
    queryAll(root, selector) {
      const roots = root === document ? (globalThis.__publicSelectionRoots ?? []) : [root];
      return roots.flatMap((scope) =>
        scope.host && !scope.host.isConnected ? [] : [...scope.querySelectorAll(selector)],
      );
    },
  }));
}

/** Hold only the next original Page inventory response; every message goes to the real server. */
export async function installPublicSelectionProbe(page) {
  await page.addInitScript(() => {
    globalThis.__publicSelectionRoots = [];
    globalThis.__publicSelectionInventoryInputs = [];
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (options) {
      const root = attach.call(this, options);
      globalThis.__publicSelectionRoots.push(root);
      return root;
    };
    // Observe the public controller at the actual send boundary. Cancellation can
    // resume inventory before the original selection's asynchronous summary returns.
    // Forward the original data and receiver unchanged; never retain authentication.
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) {
      if (typeof data === "string") {
        let request;
        try {
          request = JSON.parse(data);
        } catch {}
        if (
          request?.method === "get_component_exploration" &&
          request.params?.kind === "inventory"
        ) {
          const state = globalThis.publicSelectionMount?.controller.getSnapshot();
          globalThis.__publicSelectionInventoryInputs.push({
            id: request.id,
            sessionId: request.sessionId,
            selection: state
              ? {
                  task: state.task,
                  componentId: state.componentId,
                  busy: state.busy,
                  control: state.control,
                }
              : null,
          });
        }
      }
      return send.call(this, data);
    };
  });
  const reads = [],
    summaries = [],
    gates = [],
    unexpectedObservation = [];
  let socketSequence = 0;
  await page.routeWebSocket(
    (url) => url.pathname.endsWith("/client"),
    (socket) => {
      const server = socket.connectToServer(),
        requests = new Map(),
        connection = ++socketSequence;
      socket.onMessage((raw) => {
        let request;
        try {
          request = JSON.parse(String(raw));
        } catch {}
        if (request?.method === "get_component_inventory_observation")
          unexpectedObservation.push({ id: request.id, sessionId: request.sessionId });
        if (
          request?.method === "get_component_exploration" &&
          request.params?.kind === "inventory"
        ) {
          const read = {
            connection,
            id: request.id,
            sessionId: request.sessionId,
            technical: request.params.technical,
          };
          reads.push(read);
          requests.set(request.id, read);
          const gate = gates.find((candidate) => !candidate.read && !candidate.closed);
          if (gate) {
            gate.read = read;
            read.gate = gate;
          }
        }
        if (request?.method === "get_component_summary") {
          const read = {
            connection,
            id: request.id,
            sessionId: request.sessionId,
            componentId: request.params?.componentId,
          };
          summaries.push(read);
          requests.set(request.id, read);
        }
        server.send(raw);
      });
      server.onMessage((raw) => {
        let response;
        try {
          response = JSON.parse(String(raw));
        } catch {}
        const read = response?.type === "response" ? requests.get(response.id) : undefined;
        if (read) {
          requests.delete(response.id);
          read.response = response;
          if (read.gate && !read.gate.closed) {
            read.gate.raw = raw;
            read.gate.socket = socket;
            read.gate.received = true;
            return;
          }
          read.delivered = true;
        }
        socket.send(raw);
      });
    },
  );
  return {
    reads,
    unexpectedObservation,
    arm() {
      const gate = { closed: false, received: false };
      gates.push(gate);
      return gate;
    },
    release(gate) {
      assert(gate.received && !gate.closed, "Release exactly one original received response");
      gate.closed = true;
      gate.read.delivered = true;
      gate.socket.send(gate.raw);
    },
    cancel(gate) {
      if (gate.received && !gate.closed) this.release(gate);
      else gate.closed = true;
    },
    releaseAll() {
      for (const gate of gates) this.cancel(gate);
    },
    evidence() {
      // Authentication messages and credentials are never retained.
      return { inventory: reads.map(({ gate: _gate, ...read }) => read), summaries };
    },
  };
}

/** Called after the existing runner has authenticated and loaded the real business app. */
export async function verifyPublicSelection({ page, expect, probe }) {
  expect = expect.configure({ timeout: 20_000 });
  page.setDefaultTimeout(20_000);
  const checks = [],
    boundary = "Real fresh/current selection only; no new observation, capture or timing claim";
  let stage = "local-enhancement";
  let focusReturn;
  const shell = page.locator("public-selection=.dv-tools");
  const launcher = shell.locator(".dv-tool-launcher");
  const runtime = shell.locator('.dv-tool-panel[data-surface="runtime"]');
  const tree = runtime.locator('[aria-label="组件结构树"]');
  const surface = tree.locator("[data-dancingai-exploration-section]");
  const row = (id) => tree.locator(`[data-tree-node-id="${id.replace(/["\\]/g, "\\$&")}"]`);
  const current = (id) => row(id).locator('button[aria-current="true"]');
  const button = (name) => runtime.getByRole("button", { name, exact: true });
  async function expectPickFocus() {
    const pick = button("选择 Runtime 组件");
    try {
      await expect(pick).toBeFocused();
    } finally {
      // Preserve the assertion; capture its actual root and ancestor activity even
      // on failure. Document.activeElement alone retargets across closed roots.
      focusReturn = await pick
        .evaluate((node) => {
          const describe = (element) =>
            element
              ? {
                  tag: element.localName,
                  id: element.id,
                  label: element.getAttribute("aria-label"),
                  disabled: "disabled" in element ? element.disabled : undefined,
                }
              : null;
          const chain = [];
          let expected = node;
          for (;;) {
            const root = expected.getRootNode();
            chain.push({
              root: root instanceof ShadowRoot ? "shadow" : "document",
              mode: root instanceof ShadowRoot ? root.mode : undefined,
              expected: describe(expected),
              active: describe(root.activeElement),
              matched: root.activeElement === expected,
            });
            if (!(root instanceof ShadowRoot)) break;
            expected = root.host;
          }
          return { documentHasFocus: node.ownerDocument.hasFocus(), chain };
        })
        .catch((error) => ({ observationError: String(error) }));
    }
  }
  const waitHeld = async (gate) => {
    await expect.poll(() => gate.received, { timeout: 20_000 }).toBe(true);
    assert.equal(gate.read.response.ok, true, "Original native inventory must succeed");
    assert.equal(gate.read.response.result?.kind, "inventory");
    assert.equal(gate.read.technical, false, "Default fresh semantics");
    assert(
      isComponentExplorationResult(gate.read.response.result, {
        kind: "inventory",
        technical: false,
      }),
      "Canonical guard admits the actual native inventory",
    );
    const inputs = await page.evaluate(
      ({ id, sessionId }) =>
        globalThis.__publicSelectionInventoryInputs.filter(
          (input) => input.id === id && input.sessionId === sessionId,
        ),
      { id: gate.read.id, sessionId: gate.read.sessionId },
    );
    assert.equal(inputs.length, 1, "One public controller snapshot at this original request send");
    gate.read.selectionAtRequest = inputs[0].selection;
    assert(gate.read.selectionAtRequest, "The public full mount owns the inventory request");
    return gate.read.response.result;
  };
  const idNamed = (inventory, name) => {
    const nodes = inventory.components.filter((node) => node.displayName === name);
    assert.equal(nodes.length, 1, `Exactly one real ${name} in native inventory`);
    return nodes[0].id;
  };
  async function closeRuntime() {
    await button("关闭Runtime Inspection").click();
    await expect(runtime).toBeHidden();
    await expect(surface).toHaveCount(0);
  }
  async function acceptFirstSelected(gate, selected) {
    assert.equal(gate.read.selectionAtRequest.task, "inspect-result");
    assert.equal(
      gate.read.selectionAtRequest.componentId,
      selected,
      "First eligible inventory starts with the already confirmed selection",
    );
    // Block a possible follow-up: success must come from this first original reply.
    const followup = probe.arm();
    try {
      probe.release(gate);
      await expect(current(selected)).toHaveCount(1);
    } finally {
      probe.cancel(followup);
    }
  }
  async function reopen(selected, previous) {
    const gate = probe.arm();
    await launcher.getByRole("button", { name: "Runtime Inspection", exact: true }).click();
    await expect(runtime).toBeVisible();
    await waitHeld(gate);
    assert.equal(
      await previous.evaluate((node) => node.isConnected),
      false,
      "Close disposes the previous surface",
    );
    await acceptFirstSelected(gate, selected);
    return surface.elementHandle();
  }
  async function confirmedSelection(id) {
    await expect
      .poll(
        () =>
          page.evaluate((id) => {
            const state = window.publicSelectionMount.controller.getSnapshot();
            return (
              state.task === "inspect-result" &&
              state.componentId === id &&
              state.component?.id === id &&
              !state.busy &&
              state.control === "none"
            );
          }, id),
        { timeout: 20_000 },
      )
      .toBe(true);
  }
  async function selectPublic(id) {
    await page.evaluate(async (id) => {
      await window.publicSelectionMount.controller.selectComponent(id, "inspect");
    }, id);
    await confirmedSelection(id);
  }
  try {
    // React and Client borrow the same local Document owner. Enter its real enhancement,
    // which obtains editor/presentation leases before mounting the nested full Page.
    await page
      .locator("public-selection=.inspection-local-toolbar")
      .getByRole("button", { name: "展开 Inspection", exact: true })
      .click();
    await page
      .locator("public-selection=.inspection-local-enhancements")
      .getByRole("button", { name: "完整检查", exact: true })
      .click();
    await page.waitForFunction(() => !!window.publicSelectionMount);
    await page.evaluate(async () => {
      await window.publicSelectionMount.ready;
    });
    assert(
      await page.evaluate(() => {
        const owners = document.querySelectorAll('[data-dancingai-page-tools="local"]');
        const root = window.publicSelectionMount.element.getRootNode();
        return owners.length === 1 && root instanceof ShadowRoot && root.host === owners[0];
      }),
      "One local owner contains the full enhancement and its Client interaction boundary",
    );
    await expect(shell).toHaveCount(1);
    stage = "full-standard-entry";
    const initialMode = await shell.getAttribute("data-mode");
    assert(
      ["lightweight", "standard"].includes(initialMode),
      "Full Page has its public presentation mode",
    );
    if (initialMode === "lightweight") {
      if ((await shell.getAttribute("data-light-expanded")) === "false")
        await launcher.getByRole("button", { name: "展开 Inspection", exact: true }).click();
      await expect(shell).toHaveAttribute("data-light-expanded", "true");
      // Mode change owns cancellation, including an acquiring inline pick. Escape
      // outside an established picker instead closes the lightweight toolbar.
      await launcher.getByRole("button", { name: "切换标准模式", exact: true }).click();
    }
    await expect(shell).toHaveAttribute("data-mode", "standard");
    await expect(shell).toHaveAttribute("data-picking", "false");
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const state = window.publicSelectionMount.controller.getSnapshot();
            return !state.busy && state.control === "none" && state.canStartInspect;
          }),
        { timeout: 20_000 },
      )
      .toBe(true);
    // The existing runner uses a new browser context, not persisted open/compact panels.
    await expect(runtime).toBeHidden();
    await expect(runtime).toHaveAttribute("data-compact", "false");
    await expect(surface).toHaveCount(0);
    checks.push({
      name: "local-full-standard-entry",
      initialMode,
      oneLocalPresentationOwner: true,
      pickerReleased: true,
    });
    // Bootstrap discovers actual IDs. It is not the already-selected cold-open result.
    stage = "bootstrap";
    const bootstrap = probe.arm();
    await launcher.getByRole("button", { name: "Runtime Inspection", exact: true }).click();
    await expect(runtime).toBeVisible();
    const inventory = await waitHeld(bootstrap),
      alpha = idNamed(inventory, "SelectionAlpha"),
      beta = idNamed(inventory, "SelectionBeta");
    probe.release(bootstrap);
    // Raw inventory is broader than the semantic projection. Public selection does a
    // real summary read and pins this otherwise technical ID in the current tree.
    await selectPublic(alpha);
    await expect(current(alpha)).toHaveCount(1);
    assert.equal(await runtime.locator('[aria-label="组件位置模式"]').inputValue(), "fresh");
    checks.push({ name: "bootstrap-real-summary-selection", alpha, beta });

    let original = await surface.elementHandle();
    assert(original);
    for (const name of ["cold-existing-selection", "reopen-existing-selection"]) {
      stage = name;
      await closeRuntime();
      original = await reopen(alpha, original);
      assert(original);
      checks.push({ name, firstLegalInventoryAccepted: true, originalSelection: alpha });
    }
    for (const finish of ["cancel", "choose"]) {
      stage = `picker-${finish}`;
      focusReturn = undefined;
      const retained = original;
      await button("选择 Runtime 组件").click();
      await expect(button("取消选择")).toBeVisible();
      await expect(shell).toHaveAttribute("data-picking", "true");
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const state = window.publicSelectionMount.controller.getSnapshot();
              return state.task === "inspect-selecting" && !state.busy && state.control === "owned";
            }),
          { timeout: 20_000 },
        )
        .toBe(true);
      await expect(tree.locator("[data-tree-node-id]")).toHaveCount(0);
      assert(
        await retained.evaluate((node) => node.isConnected),
        "Picker retains its existing surface",
      );
      const gate = probe.arm(); // No pre-picker request can claim this resume gate.
      if (finish === "cancel") {
        await button("取消选择").focus();
        await expect(button("取消选择")).toBeFocused();
        await page.keyboard.press("Escape");
      } else await page.locator("#selection-beta").click();
      const result = await waitHeld(gate),
        selected = finish === "cancel" ? alpha : beta;
      assert(result.components.some((node) => node.id === selected));
      await confirmedSelection(selected);
      await expect(shell).toHaveAttribute("data-mode", "standard");
      await expect(shell).toHaveAttribute("data-picking", "false");
      await expectPickFocus();
      let eligible = gate,
        restoredAfterRequest = false;
      if (gate.read.selectionAtRequest.componentId !== selected) {
        // Real cancellation publishes idle, then Panel restores the original ID
        // through an asynchronous summary. That is a genuine selection change.
        assert.equal(finish, "cancel", "Choosing publishes its ID before resuming");
        assert.equal(gate.read.selectionAtRequest.task, "idle");
        assert.equal(gate.read.selectionAtRequest.componentId, null);
        eligible = probe.arm();
        probe.release(gate);
        await waitHeld(eligible);
        await expect(tree.locator("[data-tree-node-id]")).toHaveCount(0);
        restoredAfterRequest = true;
      }
      await acceptFirstSelected(eligible, selected);
      assert(await surface.evaluate((node, retained) => node === retained, retained));
      checks.push({
        name: `picker-${finish}`,
        selected,
        sameSurface: true,
        focusReturned: true,
        focusReturn,
        firstConfirmedSelectionReadAccepted: true,
        restoredAfterRequest,
      });
    }
    // Raw count includes technical nodes. A real new component distinguishes stale
    // acceptance even when its row is intentionally absent from the semantic view.
    stage = "real-busy-change";
    await selectPublic(alpha);
    await expect(current(alpha)).toHaveCount(1);
    const beforeCount = Number(await surface.locator(".exploration-count").innerText());
    const busy = probe.arm();
    await page.locator("#selection-add-during-busy").click();
    const busyResult = await waitHeld(busy),
      added = idNamed(busyResult, "SelectionDuringBusy");
    assert(
      busyResult.components.length > beforeCount,
      "The original native reply contains a real newly mounted component",
    );
    await selectPublic(beta);
    await expect(current(beta)).toHaveCount(1);
    const nextBusy = probe.arm();
    probe.release(busy);
    const nextBusyResult = await waitHeld(nextBusy);
    await expect(surface.locator(".exploration-count")).toHaveText(String(beforeCount));
    probe.release(nextBusy);
    await expect(surface.locator(".exploration-count")).toHaveText(
      String(nextBusyResult.components.length),
    );
    await expect(current(beta)).toHaveCount(1);
    assert(await surface.evaluate((node, retained) => node === retained, original));
    checks.push({
      name: "real-busy-change",
      staleRawCountNotPublished: true,
      beforeCount,
      heldCount: busyResult.components.length,
      acceptedCount: nextBusyResult.components.length,
      added,
      selected: beta,
    });

    stage = "legitimate-new-ID-absent-old-graph-while-busy";
    const unknown = probe.arm();
    await page.locator("#selection-add-late").click();
    const lateResult = await waitHeld(unknown),
      late = idNamed(lateResult, "SelectionLate");
    await expect(row(late)).toHaveCount(0);
    await selectPublic(late); // Actual current summary, while accepted inventory does not yet know this ID.
    await expect(current(late)).toHaveCount(0);
    const nextUnknown = probe.arm();
    probe.release(unknown);
    await waitHeld(nextUnknown);
    await expect(row(late)).toHaveCount(0);
    probe.release(nextUnknown);
    await expect(current(late)).toHaveCount(1);
    assert(await surface.evaluate((node, retained) => node === retained, original));
    checks.push({
      name: "legitimate-new-ID-absent-old-graph-while-busy",
      late,
      nativeSummaryAccepted: true,
      followupCurrent: true,
    });

    stage = "removed-real-ID-rejected-at-summary";
    await page.locator("#selection-remove-late").click();
    await expect(page.locator("#selection-late")).toHaveCount(0);
    await page.evaluate(async (id) => {
      await window.publicSelectionMount.controller.selectComponent(id, "inspect");
    }, late);
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const state = window.publicSelectionMount.controller.getSnapshot();
            return state.task === "command-error" && state.componentId === null && !state.component;
          }),
        { timeout: 20_000 },
      )
      .toBe(true);
    await expect(runtime.locator(".dv-runtime-selection h3")).toHaveCount(0);
    checks.push({ name: "removed-real-ID-rejected-at-summary", late, noCurrentAuthority: true });

    stage = "close-with-original-reply-held";
    const withdrawal = probe.arm(),
      viewport = page.viewportSize();
    assert(viewport);
    await page.setViewportSize({ ...viewport, height: viewport.height - 1 });
    await waitHeld(withdrawal);
    await closeRuntime();
    probe.release(withdrawal);
    // Let the original follow-up scheduler advance; this is a lifetime witness, not a speed budget.
    await page.waitForTimeout(151);
    await expect(surface).toHaveCount(0);
    checks.push({ name: "close-with-original-reply-held", noLateSurface: true });
    assert.deepEqual(
      probe.unexpectedObservation,
      [],
      "Selection-only consumer never switches inventory mode",
    );
    return { checks, boundary, reads: probe.evidence() };
  } catch (error) {
    error.publicSelectionEvidence = {
      stage,
      checks,
      boundary,
      focusReturn,
      reads: probe.evidence(),
    };
    throw error;
  } finally {
    probe.releaseAll();
  }
}
