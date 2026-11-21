/** @aiPurpose Preserve only credential refusal classification across the private issuer/broker boundary. */
export class TicketCredentialRefused extends Error {
  constructor() { super("DancingAI ticket issuer unavailable"); }
}
