/** Built package-root consumer: no source aliases in scripts/check-declarations.mjs. */
import type { RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import {
  connectRuntimeToServer,
  prepareRuntimeWsAuthentication,
  type RuntimeWsAuthenticatedBinding,
  type RuntimeWsAuthenticatedState,
  type RuntimeWsAuthentication,
  type RuntimeWsClientOptions,
  type RuntimeWsConnection,
  type RuntimeWsLifecycleObservation,
} from "@dancingai/inspection/transport";

export function compose(brokerResult: unknown, expected: RuntimeWsAuthenticatedBinding) {
  const authentication: RuntimeWsAuthentication = prepareRuntimeWsAuthentication(
    brokerResult,
    expected,
  );
  const bus = new ComponentDebugBus({
    appName: "different-app",
    projectId: authentication.binding.projectId,
  });
  const options: RuntimeWsClientOptions = {
    url: "wss://debug.example/runtime",
    bus,
    authentication,
  };
  const connection: RuntimeWsConnection = connectRuntimeToServer(options);
  const ready: Promise<RuntimeSession> = connection.ready;
  const authority: RuntimeWsAuthenticatedState | undefined = connection.authenticated;
  connection.subscribeLifecycle((observation: RuntimeWsLifecycleObservation) => {
    if (observation.state === "ready") {
      const binding: RuntimeWsAuthenticatedBinding | undefined = observation.authenticated?.binding;
      void binding;
    }
  });
  connection.registerHandler("consumer.echo", (params) => params);
  return { ready, authority, connection };
}

export function legacy(bus: ComponentDebugBus) {
  return connectRuntimeToServer({ url: "ws://localhost:5179/runtime", bus });
}

const wrongRole: RuntimeWsAuthenticatedBinding = {
  // @ts-expect-error Runtime authentication cannot accept a client-role binding.
  role: "client",
  profile: "authenticated-v1",
  projectId: "p",
  origin: null,
};
// @ts-expect-error Durable runtimes require a review association.
const missingReview: RuntimeWsAuthenticatedBinding = {
  role: "runtime",
  profile: "durable-v1",
  projectId: "p",
  origin: null,
};
void wrongRole;
void missingReview;
